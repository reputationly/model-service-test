import type { ErrorKind } from './types.js';

export class ServiceError extends Error {
  readonly kind: ErrorKind;
  readonly httpStatus?: number;
  readonly retryable: boolean;

  constructor(
    kind: ErrorKind,
    message: string,
    options: { httpStatus?: number; retryable?: boolean } = {},
  ) {
    super(message);
    this.name = 'ServiceError';
    this.kind = kind;
    this.httpStatus = options.httpStatus;
    this.retryable = options.retryable ?? false;
  }
}

export function asServiceError(error: unknown, fallbackKind: ErrorKind = 'internal') {
  if (error instanceof ServiceError) {
    return error;
  }
  if (error instanceof Error && error.name === 'TimeoutError') {
    return new ServiceError('timeout', 'The request timed out.');
  }
  return new ServiceError(fallbackKind, 'The operation could not be completed.');
}

export function sanitizeMessage(value: string, maxLength = 300): string {
  const collapsed = value.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= maxLength) {
    return collapsed;
  }
  return `${collapsed.slice(0, maxLength)}…`;
}

export function httpStatusToErrorKind(status: number): ErrorKind {
  if (status === 401 || status === 403) return 'http_auth';
  if (status === 429) return 'http_rate_limit';
  if (status === 404) return 'http_not_found';
  if (status === 300 || status === 301 || status === 302 || status === 303 || status === 307 || status === 308) {
    return 'redirect';
  }
  if (status >= 400 && status < 500) return 'http_bad_request';
  if (status >= 500) return 'http_server';
  return 'protocol';
}

export function looksLikeUnsupportedInput(status: number, message: string): boolean {
  if (![400, 415, 422].includes(status)) {
    return false;
  }
  const normalized = message.toLowerCase();
  const mentionsInput = /(image|audio|video|image_url|input_audio|inline.?data|media.?type|modalit|content.?type)/.test(
    normalized,
  );
  const mentionsRejection = /(not supported|unsupported|unrecognized|invalid|does not support|only supports|not allowed|at most 0\b)/.test(
    normalized,
  );
  return mentionsInput && mentionsRejection;
}
