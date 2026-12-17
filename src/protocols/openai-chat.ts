import { openHttpStream, readTextLimited } from '../core/http.js';
import { ServiceError, sanitizeMessage } from '../core/errors.js';
import type {
  InvocationResult,
  ModelInput,
  ProtocolAdapter,
  RuntimePolicy,
  TargetSnapshot,
} from '../core/types.js';
import {
  buildOpenAIChatUrl,
  failFromResponse,
  looksLikeSse,
  parseDataJson,
  getHeader,
} from './helpers.js';
import { parseSse } from './sse.js';
import { InvocationTimer, usageTotalsFromOpenAI } from './timing.js';

function audioFormat(mimeType: string | undefined): string {
  if (mimeType === 'audio/wav' || mimeType === 'audio/x-wav') return 'wav';
  if (mimeType === 'audio/mpeg' || mimeType === 'audio/mp3') return 'mp3';
  throw new ServiceError('invalid_input', 'The audio test format is not supported by this protocol.');
}

function messageContent(input: ModelInput): string | Array<Record<string, unknown>> {
  const hasMedia = input.parts.some((part) => part.type !== 'text');
  if (!hasMedia) {
    return input.parts
      .filter((part) => part.type === 'text')
      .map((part) => part.text ?? '')
      .join('\n');
  }
  return input.parts.map((part) => {
    if (part.type === 'text') {
      return { type: 'text', text: part.text ?? '' };
    }
    if (part.type === 'image') {
      return {
        type: 'image_url',
        image_url: { url: `data:${part.mimeType ?? 'image/png'};base64,${part.dataBase64 ?? ''}` },
      };
    }
    if (part.type === 'audio') {
      return {
        type: 'input_audio',
        input_audio: { data: part.dataBase64 ?? '', format: audioFormat(part.mimeType) },
      };
    }
    throw new ServiceError('invalid_input', 'This protocol cannot submit video input.');
  });
}

function messageText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') {
        const entry = item as Record<string, unknown>;
        if (entry.type === 'text' || entry.type === 'output_text') return String(entry.text ?? '');
      }
      return '';
    })
    .join('');
}

export const openAIChatAdapter: ProtocolAdapter = {
  capabilities: {
    id: 'openai-chat',
    displayName: 'OpenAI 兼容 Chat Completions',
    description: 'Chat Completions 接口，支持文本、图片和音频输入。',
    modalities: ['image', 'audio'],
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
    const system = [input.system, input.cacheablePrefix].filter(Boolean).join('\n\n');
    const messages: Array<Record<string, unknown>> = [];
    if (system) {
      messages.push({ role: 'system', content: system });
    }
    messages.push({ role: 'user', content: messageContent(input) });

    const body = JSON.stringify({
      model: target.model,
      messages,
      stream: true,
      stream_options: { include_usage: true },
      max_tokens: input.maxOutputTokens,
    });

    const response = await openHttpStream({
      url: buildOpenAIChatUrl(target.baseUrl),
      method: 'POST',
      body,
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
        const message =
          typeof parsed.error === 'string'
            ? parsed.error
            : String((parsed.error as Record<string, unknown>)?.message ?? 'upstream error');
        throw new ServiceError('http_bad_request', sanitizeMessage(message));
      }
      const choices = parsed.choices as Array<Record<string, unknown>> | undefined;
      const choice = choices?.[0];
      const message = choice?.message as Record<string, unknown> | undefined;
      const usage = usageTotalsFromOpenAI(parsed.usage as Record<string, unknown> | undefined);
      return {
        answerText: messageText(message?.content),
        metrics: timer.finish({
          httpStatus: response.statusCode,
          streamed: false,
          usage,
          finishReason: choice?.finish_reason as string | null | undefined,
          responseModel: typeof parsed.model === 'string' ? parsed.model : null,
        }),
      };
    }

    let answer = '';
    let usageRaw: Record<string, unknown> | undefined;
    let finishReason: string | null = null;
    let responseModel: string | null = null;
    let streamedContent = false;

    for await (const event of parseSse(response.stream)) {
      if (event.data.trim() === '[DONE]') {
        break;
      }
      const chunk = parseDataJson(event.data);
      if (chunk.error) {
        const message =
          typeof chunk.error === 'string'
            ? chunk.error
            : String((chunk.error as Record<string, unknown>)?.message ?? 'upstream error');
        throw new ServiceError('http_bad_request', sanitizeMessage(message));
      }
      if (chunk.usage && typeof chunk.usage === 'object') {
        usageRaw = chunk.usage as Record<string, unknown>;
      }
      if (typeof chunk.model === 'string') {
        responseModel = chunk.model;
      }
      const choices = chunk.choices as Array<Record<string, unknown>> | undefined;
      const choice = choices?.[0];
      if (!choice) continue;
      if (typeof choice.finish_reason === 'string') {
        finishReason = choice.finish_reason;
      }
      const delta = choice.delta as Record<string, unknown> | undefined;
      if (!delta) continue;

      const reasoning =
        typeof delta.reasoning_content === 'string'
          ? delta.reasoning_content
          : typeof delta.reasoning === 'string'
            ? delta.reasoning
            : '';
      if (reasoning) {
        timer.reasoningToken();
        streamedContent = true;
      }
      const answerPiece = messageText(delta.content);
      if (answerPiece) {
        timer.answerToken();
        answer += answerPiece;
        streamedContent = true;
      }
    }

    if (!streamedContent && !finishReason) {
      throw new ServiceError('protocol', 'The target did not return a model response.');
    }

    return {
      answerText: answer,
      metrics: timer.finish({
        httpStatus: response.statusCode,
        streamed: true,
        usage: usageTotalsFromOpenAI(usageRaw),
        finishReason,
        responseModel,
      }),
    };
  },
};
