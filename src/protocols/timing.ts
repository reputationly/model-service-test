import type { InvocationMetrics } from '../core/types.js';

export interface UsageTotals {
  inputTokens: number | null;
  inputTokensUncached: number | null;
  cacheReadInputTokens: number | null;
  cacheWriteInputTokens: number | null;
  outputTokens: number | null;
  cacheHitRate: number | null;
  rawUsage: Record<string, unknown> | null;
}

const numberOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

export function usageTotalsFromOpenAI(
  raw: Record<string, unknown> | null | undefined,
): UsageTotals {
  if (!raw) {
    return blankUsage();
  }
  const prompt = numberOrNull(raw.prompt_tokens);
  const completion = numberOrNull(raw.completion_tokens);
  const details = raw.prompt_tokens_details;
  const cached =
    details && typeof details === 'object'
      ? numberOrNull((details as Record<string, unknown>).cached_tokens)
      : null;
  const uncached = prompt !== null && cached !== null ? Math.max(0, prompt - cached) : prompt;
  return {
    inputTokens: prompt,
    inputTokensUncached: uncached,
    cacheReadInputTokens: cached,
    cacheWriteInputTokens: null,
    outputTokens: completion,
    cacheHitRate: prompt && cached !== null ? cached / prompt : cached === 0 ? 0 : null,
    rawUsage: raw,
  };
}

export function usageTotalsFromAnthropic(
  raw: Record<string, unknown> | null | undefined,
): UsageTotals {
  if (!raw) {
    return blankUsage();
  }
  const input = numberOrNull(raw.input_tokens);
  const cacheRead = numberOrNull(raw.cache_read_input_tokens);
  const cacheWrite = numberOrNull(raw.cache_creation_input_tokens);
  const output = numberOrNull(raw.output_tokens);
  const total =
    input !== null || cacheRead !== null || cacheWrite !== null
      ? (input ?? 0) + (cacheRead ?? 0) + (cacheWrite ?? 0)
      : null;
  return {
    inputTokens: total,
    inputTokensUncached: input,
    cacheReadInputTokens: cacheRead,
    cacheWriteInputTokens: cacheWrite,
    outputTokens: output,
    cacheHitRate: total && cacheRead !== null ? cacheRead / total : cacheRead === 0 ? 0 : null,
    rawUsage: raw,
  };
}

export function usageTotalsFromResponses(
  raw: Record<string, unknown> | null | undefined,
): UsageTotals {
  if (!raw) {
    return blankUsage();
  }
  const input = numberOrNull(raw.input_tokens);
  const output = numberOrNull(raw.output_tokens);
  const details = raw.input_tokens_details;
  const cached =
    details && typeof details === 'object'
      ? numberOrNull((details as Record<string, unknown>).cached_tokens)
      : null;
  return {
    inputTokens: input,
    inputTokensUncached: input !== null && cached !== null ? Math.max(0, input - cached) : input,
    cacheReadInputTokens: cached,
    cacheWriteInputTokens: null,
    outputTokens: output,
    cacheHitRate: input && cached !== null ? cached / input : cached === 0 ? 0 : null,
    rawUsage: raw,
  };
}

export function usageTotalsFromGemini(
  raw: Record<string, unknown> | null | undefined,
): UsageTotals {
  if (!raw) {
    return blankUsage();
  }
  const input = numberOrNull(raw.promptTokenCount);
  const output = numberOrNull(raw.candidatesTokenCount);
  const cached = numberOrNull(raw.cachedContentTokenCount);
  return {
    inputTokens: input,
    inputTokensUncached: input !== null && cached !== null ? Math.max(0, input - cached) : input,
    cacheReadInputTokens: cached,
    cacheWriteInputTokens: null,
    outputTokens: output,
    cacheHitRate: input && cached !== null ? cached / input : cached === 0 ? 0 : null,
    rawUsage: raw,
  };
}

export function blankUsage(): UsageTotals {
  return {
    inputTokens: null,
    inputTokensUncached: null,
    cacheReadInputTokens: null,
    cacheWriteInputTokens: null,
    outputTokens: null,
    cacheHitRate: null,
    rawUsage: null,
  };
}

/**
 * Measures timings with a monotonic clock. The object is created immediately
 * before opening the upstream request, so connection setup is included.
 */
export class InvocationTimer {
  private readonly start = performance.now();
  private ttfbAt: number | null = null;
  private firstAnyAt: number | null = null;
  private firstAnswerAt: number | null = null;
  private firstReasoningAt: number | null = null;
  private lastContentAt: number | null = null;

  headersReceived(): void {
    if (this.ttfbAt === null) {
      this.ttfbAt = performance.now();
    }
  }

  answerToken(): void {
    const now = performance.now();
    if (this.firstAnyAt === null) this.firstAnyAt = now;
    if (this.firstAnswerAt === null) this.firstAnswerAt = now;
    this.lastContentAt = now;
  }

  reasoningToken(): void {
    const now = performance.now();
    if (this.firstAnyAt === null) this.firstAnyAt = now;
    if (this.firstReasoningAt === null) this.firstReasoningAt = now;
    this.lastContentAt = now;
  }

  finish(options: {
    httpStatus: number;
    streamed: boolean;
    usage: UsageTotals;
    finishReason?: string | null;
    responseModel?: string | null;
  }): InvocationMetrics {
    const end = performance.now();
    const totalMs = roundMs(end - this.start);
    const firstAnyMs = this.firstAnyAt === null ? null : this.firstAnyAt - this.start;
    const firstAnswerMs = this.firstAnswerAt === null ? null : this.firstAnswerAt - this.start;
    const firstReasoningMs =
      this.firstReasoningAt === null ? null : this.firstReasoningAt - this.start;
    const outputTokens = options.usage.outputTokens;
    const tpotMs =
      firstAnyMs !== null &&
      this.lastContentAt !== null &&
      outputTokens !== null &&
      outputTokens > 1
        ? roundMs((this.lastContentAt - (this.firstAnyAt ?? this.start)) / (outputTokens - 1))
        : null;
    const outputTokensPerSecond =
      firstAnyMs !== null &&
      this.lastContentAt !== null &&
      outputTokens !== null &&
      this.lastContentAt > (this.firstAnyAt ?? this.start)
        ? outputTokens / ((this.lastContentAt - (this.firstAnyAt ?? this.start)) / 1000)
        : null;

    return {
      httpStatus: options.httpStatus,
      totalMs,
      ttfbMs: this.ttfbAt === null ? null : roundMs(this.ttfbAt - this.start),
      ttftMs: firstAnyMs === null ? null : roundMs(firstAnyMs),
      ttftAnswerMs: firstAnswerMs === null ? null : roundMs(firstAnswerMs),
      ttftReasoningMs: firstReasoningMs === null ? null : roundMs(firstReasoningMs),
      tpotMs,
      outputTokensPerSecond,
      streamed: options.streamed,
      finishReason: options.finishReason ?? null,
      responseModel: options.responseModel ?? null,
      rawUsage: options.usage.rawUsage,
      inputTokens: options.usage.inputTokens,
      inputTokensUncached: options.usage.inputTokensUncached,
      cacheReadInputTokens: options.usage.cacheReadInputTokens,
      cacheWriteInputTokens: options.usage.cacheWriteInputTokens,
      outputTokens,
      cacheHitRate: options.usage.cacheHitRate,
    };
  }
}

function roundMs(value: number): number {
  return Math.round(value * 100) / 100;
}
