import { openHttpStream, readTextLimited } from '../core/http.js';
import { ServiceError, sanitizeMessage } from '../core/errors.js';
import type {
  InvocationResult,
  ModelInput,
  ProtocolAdapter,
  RuntimePolicy,
  TargetSnapshot,
} from '../core/types.js';
import { buildAnthropicUrl, failFromResponse, getHeader, looksLikeSse, parseDataJson } from './helpers.js';
import { parseSse } from './sse.js';
import { InvocationTimer, usageTotalsFromAnthropic } from './timing.js';

function toUserContent(input: ModelInput): string | Array<Record<string, unknown>> {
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
        type: 'image',
        source: {
          type: 'base64',
          media_type: part.mimeType ?? 'image/png',
          data: part.dataBase64 ?? '',
        },
      };
    }
    throw new ServiceError('invalid_input', 'This protocol cannot submit audio or video input.');
  });
}

function textFromBlocks(blocks: unknown): string {
  if (!Array.isArray(blocks)) return '';
  return blocks
    .map((block) => {
      if (block && typeof block === 'object') {
        const item = block as Record<string, unknown>;
        if (item.type === 'text' && typeof item.text === 'string') return item.text;
      }
      return '';
    })
    .join('');
}

function mergeUsage(
  original: Record<string, unknown> | null,
  usage: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!original && !usage) return null;
  return { ...(original ?? {}), ...(usage ?? {}) };
}

function errorFromEvent(errorValue: unknown): ServiceError {
  const record =
    errorValue && typeof errorValue === 'object'
      ? (errorValue as Record<string, unknown>)
      : {};
  const message = String(record.message ?? 'upstream error');
  let kind: ServiceError['kind'] = 'http_bad_request';
  if (record.type === 'overloaded_error') kind = 'http_server';
  if (record.type === 'rate_limit_error') kind = 'http_rate_limit';
  return new ServiceError(kind, sanitizeMessage(message));
}

export const anthropicMessagesAdapter: ProtocolAdapter = {
  capabilities: {
    id: 'anthropic-messages',
    displayName: 'Anthropic Messages',
    description: 'Messages 接口，支持文本和图片，支持显式缓存标记。',
    modalities: ['image'],
    supportsStreaming: true,
    cacheMode: 'explicit',
  },

  async invoke(
    input: ModelInput,
    target: TargetSnapshot,
    apiKey: string,
    policy: RuntimePolicy,
  ): Promise<InvocationResult> {
    const timer = new InvocationTimer();
    const systemBlocks: Array<Record<string, unknown>> = [];
    if (input.system) {
      systemBlocks.push({ type: 'text', text: input.system });
    }
    if (input.cacheablePrefix) {
      systemBlocks.push({
        type: 'text',
        text: input.cacheablePrefix,
        cache_control: { type: 'ephemeral' },
      });
    }

    const body: Record<string, unknown> = {
      model: target.model,
      max_tokens: input.maxOutputTokens,
      stream: true,
      messages: [{ role: 'user', content: toUserContent(input) }],
    };
    if (systemBlocks.length > 0) {
      body.system = systemBlocks;
    }

    const response = await openHttpStream({
      url: buildAnthropicUrl(target.baseUrl),
      method: 'POST',
      body: JSON.stringify(body),
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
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
      if (parsed.type === 'error') {
        throw errorFromEvent(parsed.error);
      }
      const usageRaw = (parsed.usage as Record<string, unknown> | undefined) ?? null;
      return {
        answerText: textFromBlocks(parsed.content),
        metrics: timer.finish({
          httpStatus: response.statusCode,
          streamed: false,
          usage: usageTotalsFromAnthropic(usageRaw),
          finishReason: typeof parsed.stop_reason === 'string' ? parsed.stop_reason : null,
          responseModel: typeof parsed.model === 'string' ? parsed.model : null,
        }),
      };
    }

    let usageRaw: Record<string, unknown> | null = null;
    let responseModel: string | null = null;
    let finishReason: string | null = null;
    let answer = '';
    let sawContent = false;

    for await (const event of parseSse(response.stream)) {
      if (!event.data.trim()) continue;
      const chunk = parseDataJson(event.data);
      const type = typeof chunk.type === 'string' ? chunk.type : event.event;
      if (type === 'error') {
        throw errorFromEvent(chunk.error);
      }
      if (type === 'message_start') {
        const message = chunk.message as Record<string, unknown> | undefined;
        if (message?.usage) {
          usageRaw = mergeUsage(usageRaw, message.usage as Record<string, unknown>);
        }
        if (typeof message?.model === 'string') {
          responseModel = message.model;
        }
        continue;
      }
      if (type === 'content_block_start') {
        const block = chunk.content_block as Record<string, unknown> | undefined;
        if (block?.type === 'text' && typeof block.text === 'string' && block.text.length > 0) {
          timer.answerToken();
          answer += block.text;
          sawContent = true;
        }
        if (block?.type === 'thinking' && typeof block.thinking === 'string' && block.thinking.length > 0) {
          timer.reasoningToken();
          sawContent = true;
        }
        continue;
      }
      if (type === 'content_block_delta') {
        const delta = chunk.delta as Record<string, unknown> | undefined;
        if (delta?.type === 'text_delta' && typeof delta.text === 'string' && delta.text.length > 0) {
          timer.answerToken();
          answer += delta.text;
          sawContent = true;
        } else if (
          (delta?.type === 'thinking_delta' || delta?.type === 'reasoning_delta') &&
          typeof delta.thinking === 'string' &&
          delta.thinking.length > 0
        ) {
          timer.reasoningToken();
          sawContent = true;
        }
        continue;
      }
      if (type === 'message_delta') {
        if (chunk.usage) {
          usageRaw = mergeUsage(usageRaw, chunk.usage as Record<string, unknown>);
        }
        const delta = chunk.delta as Record<string, unknown> | undefined;
        if (typeof delta?.stop_reason === 'string') {
          finishReason = delta.stop_reason;
        }
        continue;
      }
      if (type === 'message_stop') {
        break;
      }
    }

    if (!sawContent && !finishReason) {
      throw new ServiceError('protocol', 'The target did not return a model response.');
    }

    return {
      answerText: answer,
      metrics: timer.finish({
        httpStatus: response.statusCode,
        streamed: true,
        usage: usageTotalsFromAnthropic(usageRaw),
        finishReason,
        responseModel,
      }),
    };
  },
};
