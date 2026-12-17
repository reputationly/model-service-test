import type { IncomingHttpHeaders } from 'node:http';
import { ServiceError, httpStatusToErrorKind, sanitizeMessage } from '../core/errors.js';
import { readTextLimited, safeErrorSummary, type RawHttpResponse } from '../core/http.js';

export function getHeader(headers: IncomingHttpHeaders, name: string): string {
  const value = headers[name.toLowerCase()];
  if (Array.isArray(value)) {
    return value.join(', ');
  }
  return value ?? '';
}

export function looksLikeSse(headers: IncomingHttpHeaders): boolean {
  return getHeader(headers, 'content-type').toLowerCase().includes('text/event-stream');
}

export function parseJsonSafely(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function extractErrorText(raw: string): string {
  const parsed = parseJsonSafely(raw);
  if (parsed && typeof parsed === 'object') {
    const record = parsed as Record<string, unknown>;
    const error = record.error;
    if (typeof error === 'string') return error;
    if (error && typeof error === 'object') {
      const message = (error as Record<string, unknown>).message;
      if (typeof message === 'string') return message;
    }
    if (typeof record.message === 'string') return record.message;
  }
  return raw;
}

export async function failFromResponse(
  response: RawHttpResponse,
  maxBytes = 64 * 1024,
): Promise<never> {
  let raw = '';
  try {
    raw = await readTextLimited(response.stream, maxBytes);
  } catch {
    // The status code is still useful when reading the error body fails.
  }
  const text = safeErrorSummary(extractErrorText(raw) || `HTTP ${response.statusCode}`);
  throw new ServiceError(httpStatusToErrorKind(response.statusCode), text, {
    httpStatus: response.statusCode,
    retryable: response.statusCode === 429 || response.statusCode >= 500,
  });
}

export function parseDataJson(data: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(data) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  throw new ServiceError('protocol', 'The target returned malformed streaming data.');
}

export function valueAsString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function appendToPath(baseUrl: string, suffix: string, defaultPrefix = '/v1'): string {
  const url = new URL(baseUrl);
  let path = url.pathname.replace(/\/+$/, '');
  if (!path) {
    path = defaultPrefix;
  }
  if (!path.endsWith(suffix)) {
    path = `${path}${suffix.startsWith('/') ? '' : '/'}${suffix}`;
  }
  url.pathname = path;
  return url.toString();
}

export function buildOpenAIChatUrl(baseUrl: string): string {
  const url = new URL(baseUrl);
  let path = url.pathname.replace(/\/+$/, '');
  if (!path) {
    path = '/v1';
  }
  if (!path.endsWith('/chat/completions')) {
    path = `${path}/chat/completions`;
  }
  url.pathname = path;
  return url.toString();
}

export function buildResponsesUrl(baseUrl: string): string {
  const url = new URL(baseUrl);
  let path = url.pathname.replace(/\/+$/, '');
  if (!path) {
    path = '/v1';
  }
  if (!path.endsWith('/responses')) {
    path = `${path}/responses`;
  }
  url.pathname = path;
  return url.toString();
}

export function buildAnthropicUrl(baseUrl: string): string {
  const url = new URL(baseUrl);
  let path = url.pathname.replace(/\/+$/, '');
  if (!path) {
    path = '/v1';
  }
  if (!path.endsWith('/messages')) {
    path = `${path}/messages`;
  }
  url.pathname = path;
  return url.toString();
}

export function buildGeminiUrl(baseUrl: string, model: string): string {
  const url = new URL(baseUrl);
  const cleanModel = model.replace(/^models\//, '');
  let path = url.pathname.replace(/\/+$/, '');
  if (path.includes(':streamGenerateContent')) {
    // The caller supplied a complete streaming endpoint. Preserve it.
  } else {
    if (!path) {
      path = '/v1beta';
    }
    if (!path.endsWith('/models')) {
      path = `${path}/models`;
    }
    path = `${path}/${encodeURIComponent(cleanModel)}:streamGenerateContent`;
  }
  url.pathname = path;
  url.searchParams.set('alt', 'sse');
  return url.toString();
}

export function safeBodySnippet(raw: string): string {
  return sanitizeMessage(extractErrorText(raw));
}
