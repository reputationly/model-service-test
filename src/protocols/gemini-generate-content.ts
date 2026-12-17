import { ServiceError, sanitizeMessage } from '../core/errors.js';
import { openHttpStream, readTextLimited } from '../core/http.js';
import type {
  InvocationResult,
  ModelInput,
  ProtocolAdapter,
  RuntimePolicy,
  TargetSnapshot,
} from '../core/types.js';
import { buildGeminiUrl, failFromResponse, looksLikeSse, parseDataJson } from './helpers.js';
import { parseSse } from './sse.js';
import { InvocationTimer, usageTotalsFromGemini } from './timing.js';

function toParts(input: ModelInput): Array<Record<string, unknown>> {
  return input.parts.map((part) => {
    if (part.type === 'text') {
      return { text: part.text ?? '' };
    }
    return {
      inlineData: {
        mimeType: part.mimeType ?? (part.type === 'image' ? 'image/png' : part.type === 'audio' ? 'audio/wav' : 'video/mp4'),
        data: part.dataBase64 ?? '',
      },
    };
  });
}

function extractParts(chunk: Record<string, unknown>): { answer: string; reasoning: boolean } {
  const candidates = chunk.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return { answer: '', reasoning: false };
  }
  const candidate = candidates[0] as Record<string, unknown>;
  const content = candidate.content as Record<string, unknown> | undefined;
  const parts = content?.parts;
  if (!Array.isArray(parts)) {
    return { answer: '', reasoning: false };
  }
  let answer = '';
  let reasoning = false;
  for (const part of parts) {
    if (part && typeof part === 'object') {
      const entry = part as Record<string, unknown>;
      if (entry.thought === true) {
        reasoning = true;
      } else if (typeof entry.text === 'string') {
        answer += entry.text;
      }
    }
  }
  return { answer, reasoning };
}

export const geminiGenerateContentAdapter: ProtocolAdapter = {
  capabilities: {
    id: 'gemini-generate-content',
    displayName: 'Gemini 原生 generateContent',
    description: 'Gemini 原生接口，支持文本、图片、音频和视频输入。',
    modalities: ['image', 'audio', 'video'],
    supportsStreaming: true,
    cacheMode: 'observable',
  },

  async invoke(
    input: ModelInput,
    target: TargetSnapshot,
    apiKey: string,
    policy: RuntimePolicy,
  ): Promise<InvocationResult> {
    const timer = new InvocationTimer();
    const body: Record<string, unknown> = {
      contents: [{ role: 'user', parts: toParts(input) }],
      generationConfig: { maxOutputTokens: input.maxOutputTokens },
    };
    const system = [input.system, input.cacheablePrefix].filter(Boolean).join('\n\n');
    if (system) {
      body.systemInstruction = { parts: [{ text: system }] };
    }

    const response = await openHttpStream({
      url: buildGeminiUrl(target.baseUrl, target.model),
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'x-goog-api-key': apiKey },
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
        const errorValue = parsed.error as Record<string, unknown>;
        throw new ServiceError('http_bad_request', sanitizeMessage(String(errorValue.message ?? 'upstream error')));
      }
      const extracted = extractParts(parsed);
      const usage = usageTotalsFromGemini(
        parsed.usageMetadata as Record<string, unknown> | undefined,
      );
      return {
        answerText: extracted.answer,
        metrics: timer.finish({
          httpStatus: response.statusCode,
          streamed: false,
          usage,
          finishReason:
            Array.isArray(parsed.candidates) && parsed.candidates[0]
              ? String((parsed.candidates[0] as Record<string, unknown>).finishReason ?? '') || null
              : null,
          responseModel: typeof parsed.modelVersion === 'string' ? parsed.modelVersion : null,
        }),
      };
    }

    let answer = '';
    let usageRaw: Record<string, unknown> | undefined;
    let finishReason: string | null = null;
    let responseModel: string | null = null;
    let sawContent = false;

    for await (const event of parseSse(response.stream)) {
      if (!event.data.trim()) continue;
      const chunk = parseDataJson(event.data);
      if (chunk.error) {
        const err = chunk.error as Record<string, unknown>;
        throw new ServiceError('http_bad_request', sanitizeMessage(String(err.message ?? 'upstream error')));
      }
      if (chunk.usageMetadata && typeof chunk.usageMetadata === 'object') {
        usageRaw = chunk.usageMetadata as Record<string, unknown>;
      }
      if (typeof chunk.modelVersion === 'string') {
        responseModel = chunk.modelVersion;
      }
      const candidates = chunk.candidates;
      if (Array.isArray(candidates) && candidates[0] && typeof candidates[0] === 'object') {
        const candidate = candidates[0] as Record<string, unknown>;
        if (typeof candidate.finishReason === 'string') {
          finishReason = candidate.finishReason;
        }
      }
      const extracted = extractParts(chunk);
      if (extracted.reasoning) {
        timer.reasoningToken();
        sawContent = true;
      }
      if (extracted.answer) {
        timer.answerToken();
        answer += extracted.answer;
        sawContent = true;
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
        usage: usageTotalsFromGemini(usageRaw),
        finishReason,
        responseModel,
      }),
    };
  },
};
