import { openHttpStream, readTextLimited } from '../core/http.js';
import { ServiceError, sanitizeMessage } from '../core/errors.js';
import type {
  InvocationResult,
  ModelInput,
  ProtocolAdapter,
  RuntimePolicy,
  TargetSnapshot,
} from '../core/types.js';
import { buildResponsesUrl, failFromResponse, looksLikeSse, parseDataJson } from './helpers.js';
import { parseSse } from './sse.js';
import { InvocationTimer, usageTotalsFromResponses } from './timing.js';

function buildInput(input: ModelInput): Array<Record<string, unknown>> {
  const hasMedia = input.parts.some((part) => part.type !== 'text');
  if (!hasMedia) {
    return [
      {
        role: 'user',
        content: input.parts
          .filter((part) => part.type === 'text')
          .map((part) => ({ type: 'input_text', text: part.text ?? '' })),
      },
    ];
  }
  return [
    {
      role: 'user',
      content: input.parts.map((part) => {
        if (part.type === 'text') {
          return { type: 'input_text', text: part.text ?? '' };
        }
        if (part.type === 'image') {
          return {
            type: 'input_image',
            image_url: `data:${part.mimeType ?? 'image/png'};base64,${part.dataBase64 ?? ''}`,
          };
        }
        throw new ServiceError('invalid_input', 'This protocol cannot submit audio or video input.');
      }),
    },
  ];
}

function responseText(response: Record<string, unknown>): string {
  const output = response.output;
  if (!Array.isArray(output)) return '';
  let text = '';
  for (const item of output) {
    if (!item || typeof item !== 'object') continue;
    const message = item as Record<string, unknown>;
    const content = message.content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (!part || typeof part !== 'object') continue;
      const block = part as Record<string, unknown>;
      if ((block.type === 'output_text' || block.type === 'text') && typeof block.text === 'string') {
        text += block.text;
      }
    }
  }
  return text;
}

export const openAIResponsesAdapter: ProtocolAdapter = {
  capabilities: {
    id: 'openai-responses',
    displayName: 'OpenAI Responses',
    description: 'Responses 接口，支持文本和图片输入。',
    modalities: ['image'],
    supportsStreaming: true,
    cacheMode: 'auto',
  },

  async invoke(
    input: ModelInput,
    target: TargetSnapshot,
    apiKey: string,
    policy: RuntimePolicy,
  ): Promise<InvocationResult> {
    const timer = new InvocationTimer();
    const body: Record<string, unknown> = {
      model: target.model,
      input: buildInput(input),
      stream: true,
      max_output_tokens: input.maxOutputTokens,
    };
    const instructions = [input.system, input.cacheablePrefix].filter(Boolean).join('\n\n');
    if (instructions) {
      body.instructions = instructions;
    }

    const response = await openHttpStream({
      url: buildResponsesUrl(target.baseUrl),
      method: 'POST',
      body: JSON.stringify(body),
      headers: { authorization: `Bearer ${apiKey}` },
      policy,
    });
    timer.headersReceived();

    if (response.statusCode < 200 || response.statusCode >= 300) {
      await failFromResponse(response);
    }

    if (!looksLikeSse(response.headers)) {
      const raw = await readTextLimited(response.stream, 2 * 1024 * 1024);
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        throw new ServiceError('protocol', 'The target returned a non-JSON response.');
      }
      if (parsed.error) {
        const err = parsed.error as Record<string, unknown>;
        throw new ServiceError('http_bad_request', sanitizeMessage(String(err.message ?? 'upstream error')));
      }
      return {
        answerText: responseText(parsed),
        metrics: timer.finish({
          httpStatus: response.statusCode,
          streamed: false,
          usage: usageTotalsFromResponses(parsed.usage as Record<string, unknown> | undefined),
          finishReason: typeof parsed.status === 'string' ? parsed.status : null,
          responseModel: typeof parsed.model === 'string' ? parsed.model : null,
        }),
      };
    }

    let answer = '';
    let usageRaw: Record<string, unknown> | undefined;
    let finishReason: string | null = null;
    let responseModel: string | null = null;
    let sawContent = false;
    let terminal = false;

    for await (const event of parseSse(response.stream)) {
      if (!event.data.trim()) continue;
      const chunk = parseDataJson(event.data);
      const type = typeof chunk.type === 'string' ? chunk.type : event.event;
      if (type === 'response.output_text.delta') {
        if (typeof chunk.delta === 'string' && chunk.delta) {
          timer.answerToken();
          answer += chunk.delta;
          sawContent = true;
        }
        continue;
      }
      if (type.includes('reasoning') && type.endsWith('.delta')) {
        if (typeof chunk.delta === 'string' && chunk.delta) {
          timer.reasoningToken();
          sawContent = true;
        }
        continue;
      }
      if (type === 'response.completed' || type === 'response.incomplete') {
        const result = chunk.response as Record<string, unknown> | undefined;
        if (result) {
          if (!answer) answer = responseText(result);
          if (result.usage) usageRaw = result.usage as Record<string, unknown>;
          if (typeof result.model === 'string') responseModel = result.model;
          if (typeof result.status === 'string') finishReason = result.status;
        }
        terminal = true;
        break;
      }
      if (type === 'response.failed' || type === 'error') {
        const responseValue = chunk.response as Record<string, unknown> | undefined;
        const errorValue = (responseValue?.error ?? chunk.error) as Record<string, unknown> | undefined;
        throw new ServiceError('http_server', sanitizeMessage(String(errorValue?.message ?? 'upstream error')));
      }
    }

    if (!sawContent && !terminal) {
      throw new ServiceError('protocol', 'The target did not return a model response.');
    }

    return {
      answerText: answer,
      metrics: timer.finish({
        httpStatus: response.statusCode,
        streamed: true,
        usage: usageTotalsFromResponses(usageRaw),
        finishReason,
        responseModel,
      }),
    };
  },
};
