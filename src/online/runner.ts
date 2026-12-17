import { createHash } from 'node:crypto';
import { ServiceError, asServiceError } from '../core/errors.js';
import type { ErrorKind, InvocationResult, ModelInput, ProtocolId, RuntimePolicy, TargetSnapshot } from '../core/types.js';
import { PROTOCOL_IDS } from '../core/types.js';
import { getAdapter } from '../protocols/index.js';
import { signHs256, verifyHs256 } from './auth.js';

export type RunnerEnv = Record<string, string | undefined>;

interface RunnerTokenPayload {
  iss: 'model-service-test';
  aud: 'model-service-test-runner';
  sub: string;
  jti: string;
  bodyHash: string;
  iat: number;
  exp: number;
}

export interface RunnerPayload {
  protocol: ProtocolId;
  baseUrl: string;
  model: string;
  input: ModelInput;
  apiKey: string;
}

function bodyHash(body: string): string {
  return createHash('sha256').update(body).digest('hex');
}

function nowSeconds(now: Date): number {
  return Math.floor(now.getTime() / 1000);
}

export function issueRunnerToken(
  runId: string,
  stepId: string,
  body: string,
  secret: string,
  now: Date = new Date(),
  ttlSeconds = 90,
): string {
  const issued = nowSeconds(now);
  const payload: RunnerTokenPayload = {
    iss: 'model-service-test',
    aud: 'model-service-test-runner',
    sub: `${runId}:${stepId}`,
    jti: createHash('sha256').update(`${body}:${issued}`).digest('hex').slice(0, 24),
    bodyHash: bodyHash(body),
    iat: issued,
    exp: issued + ttlSeconds,
  };
  return signHs256(payload, secret);
}

function validRunnerToken(
  token: string,
  secret: string,
  body: string,
  now: Date,
): boolean {
  const payload = verifyHs256(token, secret) as Partial<RunnerTokenPayload> | null;
  if (!payload) return false;
  if (
    payload.iss !== 'model-service-test' ||
    payload.aud !== 'model-service-test-runner' ||
    payload.bodyHash !== bodyHash(body) ||
    typeof payload.exp !== 'number' ||
    typeof payload.iat !== 'number'
  ) {
    return false;
  }
  const nowEpoch = nowSeconds(now);
  return payload.exp > nowEpoch && payload.iat <= nowEpoch + 30;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

function clampInt(value: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

function parsePorts(value: string | undefined): number[] {
  const raw = value?.split(',').map((part) => Number(part.trim())).filter((port) => Number.isInteger(port) && port > 0 && port < 65536);
  if (!raw || raw.length === 0) return [443, 8443, 8080, 8000];
  return [...new Set(raw)];
}

export function runnerPolicyFromEnv(env: RunnerEnv): RuntimePolicy {
  return {
    allowPrivateNetwork: false,
    allowInsecureHttp: env.MST_RUNNER_ALLOW_HTTP === '1',
    allowedPorts: parsePorts(env.MST_RUNNER_ALLOWED_PORTS),
    timeoutMs: clampInt(env.MST_RUNNER_TIMEOUT_MS, 100000, 1000, 115000),
    maxResponseBytes: clampInt(env.MST_RUNNER_MAX_RESPONSE_BYTES, 4 * 1024 * 1024, 1024, 6 * 1024 * 1024),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validateRunnerPayload(value: unknown): RunnerPayload {
  if (!isRecord(value)) throw new ServiceError('invalid_input', 'Runner payload is invalid.');
  if (typeof value.protocol !== 'string' || !PROTOCOL_IDS.includes(value.protocol as ProtocolId)) {
    throw new ServiceError('invalid_input', 'Runner protocol is invalid.');
  }
  if (typeof value.baseUrl !== 'string' || typeof value.model !== 'string' || typeof value.apiKey !== 'string') {
    throw new ServiceError('invalid_input', 'Runner target is incomplete.');
  }
  if (!isRecord(value.input) || !Array.isArray(value.input.parts)) {
    throw new ServiceError('invalid_input', 'Runner input is invalid.');
  }
  const input = value.input as unknown as ModelInput;
  if (!Number.isInteger(input.maxOutputTokens) || input.maxOutputTokens < 1 || input.maxOutputTokens > 4096) {
    throw new ServiceError('invalid_input', 'Output token limit is invalid.');
  }
  for (const part of input.parts) {
    if (!part || typeof part !== 'object') throw new ServiceError('invalid_input', 'Runner input part is invalid.');
    if (!['text', 'image', 'audio', 'video'].includes(part.type)) {
      throw new ServiceError('invalid_input', 'Runner input type is invalid.');
    }
    if (part.type === 'text' && typeof part.text !== 'string') {
      throw new ServiceError('invalid_input', 'Runner text input is invalid.');
    }
    if (part.type !== 'text' && (typeof part.dataBase64 !== 'string' || typeof part.mimeType !== 'string')) {
      throw new ServiceError('invalid_input', 'Runner media input is invalid.');
    }
  }
  return {
    protocol: value.protocol as ProtocolId,
    baseUrl: value.baseUrl,
    model: value.model,
    input,
    apiKey: value.apiKey,
  };
}

export interface RunnerOptions {
  now?: Date;
  policy?: RuntimePolicy;
  maxBodyBytes?: number;
}

/**
 * The Runner has no database access and no evaluator or SSO secrets. It only
 * verifies a short-lived service token and performs one model invocation.
 */
export async function handleRunnerRequest(
  request: Request,
  env: RunnerEnv,
  options: RunnerOptions = {},
): Promise<Response> {
  if (request.method !== 'POST') {
    return json({ ok: false, error: { code: 'method_not_allowed' } }, 405);
  }
  const secret = env.MST_RUNNER_SECRET;
  if (!secret) {
    return json({ ok: false, error: { code: 'runner_not_configured' } }, 503);
  }
  const authorization = request.headers.get('authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice('Bearer '.length) : '';
  if (!token) {
    return json({ ok: false, error: { code: 'unauthorized' } }, 401);
  }

  let body = '';
  try {
    body = await request.text();
  } catch {
    return json({ ok: false, error: { code: 'invalid_body' } }, 400);
  }
  if (body.length > (options.maxBodyBytes ?? 5 * 1024 * 1024)) {
    return json({ ok: false, error: { code: 'body_too_large' } }, 413);
  }
  if (!validRunnerToken(token, secret, body, options.now ?? new Date())) {
    return json({ ok: false, error: { code: 'unauthorized' } }, 401);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(body) as unknown;
  } catch {
    return json({ ok: false, error: { code: 'invalid_json' } }, 400);
  }

  const policy = options.policy ?? runnerPolicyFromEnv(env);
  try {
    const payload = validateRunnerPayload(parsed);
    const adapter = getAdapter(payload.protocol);
    const target: TargetSnapshot = {
      protocol: payload.protocol,
      baseUrl: payload.baseUrl,
      model: payload.model,
    };
    const invocation = await adapter.invoke(payload.input, target, payload.apiKey, policy);
    return json({ ok: true, invocation });
  } catch (error) {
    const serviceError = asServiceError(error);
    return json(
      {
        ok: false,
        error: {
          kind: serviceError.kind,
          message: serviceError.message,
          ...(serviceError.httpStatus !== undefined ? { httpStatus: serviceError.httpStatus } : {}),
        },
      },
      200,
    );
  }
}

export function runnerErrorFromPayload(payload: unknown): ServiceError {
  if (!isRecord(payload)) {
    return new ServiceError('internal', 'The runner returned an invalid result.');
  }
  const error = payload.error;
  if (!isRecord(error)) {
    return new ServiceError('internal', 'The runner returned an invalid result.');
  }
  const text = typeof error.message === 'string' ? error.message : 'The runner request failed.';
  const allowed: ErrorKind[] = [
    'invalid_input',
    'blocked_target',
    'insecure_transport',
    'timeout',
    'network',
    'http_auth',
    'http_rate_limit',
    'http_not_found',
    'http_bad_request',
    'http_server',
    'redirect',
    'unsupported_input',
    'protocol',
    'internal',
  ];
  const kind =
    typeof error.kind === 'string' && allowed.includes(error.kind as ErrorKind)
      ? (error.kind as ErrorKind)
      : 'internal';
  return new ServiceError(kind, text, {
    httpStatus: typeof error.httpStatus === 'number' ? error.httpStatus : undefined,
  });
}
