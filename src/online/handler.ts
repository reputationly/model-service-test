import { randomUUID } from 'node:crypto';
import { asServiceError, ServiceError } from '../core/errors.js';
import { parseAndValidateBaseUrl } from '../core/http.js';
import { buildReport } from '../core/report.js';
import {
  attachStepResult,
  cancelRun,
  createRunRecord,
  markRemainingSkipped,
  toPublicRun,
} from '../core/runs.js';
import { evaluateFailure, evaluateInvocation, shouldAbortAfterStep } from '../core/runner.js';
import { materializeStep, SUITE_VERSION } from '../core/suites.js';
import { PROTOCOL_IDS, type CreateRunBody, type RunRecord, type SuiteId } from '../core/types.js';
import { PROTOCOL_CAPABILITIES, getAdapter } from '../protocols/index.js';
import {
  buildSessionCookie,
  clearSessionCookie,
  issueSessionToken,
  isAdmin,
  parseCookies,
  SESSION_COOKIE_NAME,
  verifySessionToken,
  verifySsoToken,
  type SessionUser,
} from './auth.js';
import {
  issueRunnerToken,
  runnerErrorFromPayload,
  runnerPolicyFromEnv,
  type RunnerEnv,
  type RunnerPayload,
} from './runner.js';
import {
  OnlineStoreError,
  type CapabilityRecord,
  type OnlineStore,
  type QuotaLimits,
} from './store.js';
import { encryptSecret, secretHint } from './crypto.js';

const APP_NAME = '模型服务测试';
const APP_VERSION = '0.1.0';

export type OnlineEnv = RunnerEnv & {
  MST_NEW_API_URL?: string;
  MST_SSO_SECRET?: string;
  MST_SESSION_SECRET?: string;
  MST_RUNNER_URL?: string;
  MST_RUNNER_SECRET?: string;
  MST_COOKIE_SECURE?: string;
};

export interface RunnerHttpResult {
  ok: boolean;
  invocation?: import('../core/types.js').InvocationResult;
  error?: { kind?: string; message?: string; httpStatus?: number };
}

export interface RunnerCall {
  url: string;
  body: string;
  token: string;
}

export type RunnerCaller = (call: RunnerCall) => Promise<RunnerHttpResult>;

export interface OnlineHandlerOptions {
  env: OnlineEnv;
  store: OnlineStore | null;
  invokeRunner?: RunnerCaller;
  now?: () => Date;
}

class OnlineHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      ...headers,
    },
  });
}

function redirect(location: string, headers: Record<string, string> = {}): Response {
  return new Response(null, {
    status: 302,
    headers: {
      location,
      'cache-control': 'no-store',
      ...headers,
    },
  });
}

function errorResponse(status: number, code: string, message: string): Response {
  return json({ error: { code, message } }, status);
}

function parseInteger(value: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

function quotaLimits(env: OnlineEnv): QuotaLimits {
  return {
    maxActiveRuns: parseInteger(env.MST_MAX_ACTIVE_RUNS, 1, 1, 10),
    dailyRunLimit: parseInteger(env.MST_DAILY_RUN_LIMIT, 10, 1, 1000),
    activeMinutes: parseInteger(env.MST_ACTIVE_MINUTES, 30, 2, 24 * 60),
    maxGlobalActive: parseInteger(env.MST_MAX_GLOBAL_ACTIVE, 50, 1, 500),
  };
}

function authenticate(request: Request, env: OnlineEnv, now: Date): SessionUser | null {
  if (!env.MST_SESSION_SECRET) return null;
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;
  return verifySessionToken(token, env.MST_SESSION_SECRET, now);
}

function requireUser(request: Request, env: OnlineEnv, now: Date): SessionUser {
  const user = authenticate(request, env, now);
  if (!user) {
    throw new OnlineHttpError(401, 'unauthorized', '请先登录有效的 new-api 账号。');
  }
  return user;
}

function assertSameOrigin(request: Request): void {
  if (!['POST', 'DELETE', 'PATCH', 'PUT'].includes(request.method)) return;
  const origin = request.headers.get('origin');
  if (!origin) return;
  if (origin !== new URL(request.url).origin) {
    throw new OnlineHttpError(403, 'bad_origin', '不接受跨站写请求。');
  }
}

function isSuite(value: unknown): value is SuiteId {
  return value === 'quick' || value === 'full';
}

function validateCreateBody(value: unknown): CreateRunBody {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new OnlineHttpError(400, 'invalid_body', '请求体不是有效的 JSON 对象。');
  }
  const body = value as Record<string, unknown>;
  if (typeof body.protocol !== 'string' || !PROTOCOL_IDS.includes(body.protocol as (typeof PROTOCOL_IDS)[number])) {
    throw new OnlineHttpError(400, 'unsupported_protocol', '请选择受支持的接口协议。');
  }
  if (typeof body.baseUrl !== 'string' || !body.baseUrl.trim()) {
    throw new OnlineHttpError(400, 'missing_base_url', '请填写 API 地址。');
  }
  if (typeof body.model !== 'string' || !body.model.trim()) {
    throw new OnlineHttpError(400, 'missing_model', '请填写目标模型。');
  }
  if (!isSuite(body.suite)) {
    throw new OnlineHttpError(400, 'invalid_suite', '请选择快速体检或完整测试。');
  }
  return { protocol: body.protocol as CreateRunBody['protocol'], baseUrl: body.baseUrl, model: body.model, suite: body.suite };
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = (await request.json()) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new OnlineHttpError(400, 'invalid_json', '请求体不是有效的 JSON。');
  }
}

function summarize(run: RunRecord) {
  const report = buildReport(run, getAdapter(run.target.protocol).capabilities);
  return {
    id: run.id,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
    model: run.target.model,
    protocol: run.target.protocol,
    suite: run.suite,
    status: run.status,
    summary: report.summary,
    completedSteps: run.steps.filter((step) => step.result).length,
    totalSteps: run.steps.length,
  };
}

function capabilityView(record: CapabilityRecord) {
  return {
    id: record.id,
    label: record.label,
    kind: record.kind,
    protocol: record.protocol,
    baseUrl: record.baseUrl,
    model: record.model,
    secretHint: record.secretHint,
    timeoutMs: record.timeoutMs,
    maxOutputTokens: record.maxOutputTokens,
    enabled: record.enabled,
    updatedBy: record.updatedBy,
    updatedAt: record.updatedAt,
  };
}

function validateCapabilityBody(
  value: unknown,
  existing: CapabilityRecord | null,
): {
  label: string;
  protocol: string;
  baseUrl: string;
  model: string;
  apiKey: string | null;
  timeoutMs: number;
  maxOutputTokens: number;
  enabled: boolean;
} {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new OnlineHttpError(400, 'invalid_body', '请求体不是有效的 JSON 对象。');
  }
  const body = value as Record<string, unknown>;
  const label = typeof body.label === 'string' ? body.label.trim() : '';
  const protocol = typeof body.protocol === 'string' ? body.protocol : '';
  const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : '';
  const model = typeof body.model === 'string' ? body.model.trim() : '';
  if (!label || label.length > 80) throw new OnlineHttpError(400, 'invalid_label', '请填写配置名称（不超过 80 字）。');
  if (!PROTOCOL_IDS.includes(protocol as (typeof PROTOCOL_IDS)[number])) {
    throw new OnlineHttpError(400, 'unsupported_protocol', '请选择受支持的接口协议。');
  }
  if (!baseUrl) throw new OnlineHttpError(400, 'missing_base_url', '请填写评审服务的 API 地址。');
  try {
    parseAndValidateBaseUrl(baseUrl, { allowInsecureHttp: true, allowedPorts: null });
  } catch (error) {
    const mapped = asServiceError(error);
    throw new OnlineHttpError(400, mapped.kind, mapped.message);
  }
  if (!model) throw new OnlineHttpError(400, 'missing_model', '请填写评审模型。');
  const rawApiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  if (!existing && !rawApiKey) {
    throw new OnlineHttpError(400, 'missing_api_key', '请填写评审服务的 API Key。');
  }
  const timeoutMs =
    typeof body.timeoutMs === 'number' && Number.isFinite(body.timeoutMs)
      ? Math.min(100000, Math.max(1000, Math.trunc(body.timeoutMs)))
      : existing?.timeoutMs ?? 30000;
  const maxOutputTokens =
    typeof body.maxOutputTokens === 'number' && Number.isFinite(body.maxOutputTokens)
      ? Math.min(2048, Math.max(1, Math.trunc(body.maxOutputTokens)))
      : existing?.maxOutputTokens ?? 256;
  const enabled = typeof body.enabled === 'boolean' ? body.enabled : existing?.enabled ?? true;
  return { label, protocol, baseUrl: baseUrl.replace(/\/+$/, ''), model, apiKey: rawApiKey || null, timeoutMs, maxOutputTokens, enabled };
}

function onlineConfig(env: OnlineEnv) {
  const policy = runnerPolicyFromEnv(env);
  const newApiBase = env.MST_NEW_API_URL?.replace(/\/+$/, '');
  return {
    appName: APP_NAME,
    version: APP_VERSION,
    mode: 'online',
    suiteVersion: SUITE_VERSION,
    protocols: PROTOCOL_CAPABILITIES,
    features: {
      history: true,
      quota: true,
      judge: false,
      adminCapabilities: true,
      login: true,
      sessions: true,
    },
    policy: {
      allowPrivateNetwork: false,
      allowInsecureHttp: policy.allowInsecureHttp,
      timeoutMs: policy.timeoutMs,
    },
    loginUrl: newApiBase ? `${newApiBase}/api/model-test/start` : null,
  };
}

function defaultRunnerCaller(): RunnerCaller {
  return async ({ url, body, token }) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        authorization: `Bearer ${token}`,
      },
      body,
    });
    if (!response.ok) {
      throw new OnlineHttpError(502, 'runner_unavailable', '测试执行器暂时不可用。');
    }
    try {
      const parsed = (await response.json()) as RunnerHttpResult;
      if (typeof parsed?.ok !== 'boolean') throw new Error('invalid result');
      return parsed;
    } catch {
      throw new OnlineHttpError(502, 'runner_invalid_response', '测试执行器返回了无法识别的结果。');
    }
  };
}

function mapStoreError(error: unknown): never {
  if (error instanceof OnlineStoreError) {
    const status =
      error.code === 'active_limit' || error.code === 'daily_limit'
        ? 429
        : error.code === 'global_limit'
          ? 503
          : error.code === 'not_found'
            ? 404
            : error.code === 'conflict'
              ? 409
              : 503;
    throw new OnlineHttpError(status, error.code, error.message);
  }
  throw error;
}

export function createOnlineHandler(options: OnlineHandlerOptions): (request: Request) => Promise<Response> {
  const env = options.env;
  const now = options.now ?? (() => new Date());
  const invokeRunner = options.invokeRunner ?? defaultRunnerCaller();
  const cookieSecure = env.MST_COOKIE_SECURE !== '0';

  return async function handle(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method.toUpperCase();
      assertSameOrigin(request);

      if (path === '/api/config' && method === 'GET') {
        return json(onlineConfig(env));
      }

      if (path === '/api/auth/login' && method === 'GET') {
        const loginUrl = onlineConfig(env).loginUrl;
        if (!loginUrl) return errorResponse(503, 'login_not_configured', '登录地址还未配置。');
        return redirect(loginUrl);
      }

      if (path === '/api/auth/callback' && method === 'GET') {
        const token = url.searchParams.get('token') ?? '';
        if (!env.MST_SSO_SECRET) return errorResponse(503, 'sso_not_configured', '登录密钥还未配置。');
        const user = verifySsoToken(token, env.MST_SSO_SECRET, now());
        if (!user) return errorResponse(401, 'invalid_sso_token', '登录票据无效或已过期，请从 new-api 重新进入。');
        if (!env.MST_SESSION_SECRET) return errorResponse(503, 'session_not_configured', '会话密钥还未配置。');
        const session = issueSessionToken(user, env.MST_SESSION_SECRET, now());
        return redirect('/#/new', { 'set-cookie': buildSessionCookie(session, cookieSecure) });
      }

      if (path === '/api/auth/session' && method === 'GET') {
        const user = authenticate(request, env, now());
        if (!user) return errorResponse(401, 'unauthorized', '尚未登录。');
        return json({ user: { id: user.id, role: user.role, isAdmin: isAdmin(user) } });
      }

      if (path === '/api/auth/logout' && method === 'POST') {
        return json({ ok: true }, 200, { 'set-cookie': clearSessionCookie(cookieSecure) });
      }

      // Everything below needs a valid new-api-backed session and a configured store.
      const user = requireUser(request, env, now());
      if (!options.store) {
        return errorResponse(503, 'store_not_configured', '在线存储还未配置。');
      }
      const store = options.store;

      if (path.startsWith('/api/admin/')) {
        if (!isAdmin(user)) {
          throw new OnlineHttpError(403, 'admin_required', '只有管理员可以管理评审模型配置。');
        }

        if (path === '/api/admin/capabilities' && method === 'GET') {
          const records = await store.listCapabilities();
          return json({ capabilities: records.map(capabilityView) });
        }

        if (path === '/api/admin/capabilities' && method === 'POST') {
          const input = validateCapabilityBody(await readJson(request), null);
          if (!env.MST_CONFIG_KEY) {
            throw new OnlineHttpError(503, 'config_key_not_configured', '在线配置加密主密钥还未配置。');
          }
          const updatedAt = now();
          const encryptedSecret = encryptSecret(input.apiKey as string, env.MST_CONFIG_KEY);
          const record: CapabilityRecord = {
            id: randomUUID(),
            label: input.label,
            kind: 'judge',
            protocol: input.protocol,
            baseUrl: input.baseUrl,
            model: input.model,
            encryptedSecret,
            secretHint: secretHint(input.apiKey as string),
            timeoutMs: input.timeoutMs,
            maxOutputTokens: input.maxOutputTokens,
            enabled: input.enabled,
            updatedBy: user.id,
            updatedAt: updatedAt.toISOString(),
          };
          await store.createCapability(record);
          return json({ capability: capabilityView(record) }, 201);
        }

        const capabilityMatch = /^\/api\/admin\/capabilities\/([^/]+)$/.exec(path);
        if (capabilityMatch && method === 'PUT') {
          const id = decodeURIComponent(capabilityMatch[1]);
          const existing = await store.getCapability(id);
          if (!existing) throw new OnlineHttpError(404, 'capability_not_found', '找不到这个评审模型配置。');
          const input = validateCapabilityBody(await readJson(request), existing);
          let encryptedSecret = existing.encryptedSecret;
          let hint = existing.secretHint;
          if (input.apiKey) {
            if (!env.MST_CONFIG_KEY) {
              throw new OnlineHttpError(503, 'config_key_not_configured', '在线配置加密主密钥还未配置。');
            }
            encryptedSecret = encryptSecret(input.apiKey, env.MST_CONFIG_KEY);
            hint = secretHint(input.apiKey);
          }
          const record: CapabilityRecord = {
            ...existing,
            label: input.label,
            protocol: input.protocol,
            baseUrl: input.baseUrl,
            model: input.model,
            encryptedSecret,
            secretHint: hint,
            timeoutMs: input.timeoutMs,
            maxOutputTokens: input.maxOutputTokens,
            enabled: input.enabled,
            updatedBy: user.id,
            updatedAt: now().toISOString(),
          };
          await store.saveCapability(record);
          return json({ capability: capabilityView(record) });
        }
        if (capabilityMatch && method === 'DELETE') {
          const removed = await store.deleteCapability(decodeURIComponent(capabilityMatch[1]));
          if (!removed) throw new OnlineHttpError(404, 'capability_not_found', '找不到这个评审模型配置。');
          return json({ ok: true });
        }

        throw new OnlineHttpError(404, 'not_found', '接口不存在。');
      }

      if (path === '/api/runs' && method === 'GET') {
        const runs = await store.listRuns(user.id);
        return json({ runs: runs.map((item) => summarize(item.run)) });
      }

      if (path === '/api/runs' && method === 'POST') {
        const input = validateCreateBody(await readJson(request));
        const capabilities = getAdapter(input.protocol).capabilities;
        // The Runner applies the real egress policy. This check rejects malformed
        // and obviously disallowed base addresses early without resolving DNS.
        const policy = {
          allowPrivateNetwork: true,
          allowInsecureHttp: true,
          allowedPorts: null,
          timeoutMs: 1,
          maxResponseBytes: 1,
        };
        let run: RunRecord;
        try {
          run = createRunRecord(input, capabilities, policy);
        } catch (error) {
          const serviceError = asServiceError(error);
          throw new OnlineHttpError(400, serviceError.kind, serviceError.message);
        }
        try {
          await store.createRun(user.id, run, quotaLimits(env));
        } catch (error) {
          mapStoreError(error);
        }
        return json(
          { run: toPublicRun(run), report: buildReport(run, capabilities) },
          201,
        );
      }

      const stepMatch = /^\/api\/runs\/([^/]+)\/steps\/(.+)$/.exec(path);
      if (stepMatch && method === 'POST') {
        const runId = decodeURIComponent(stepMatch[1]);
        const stepId = decodeURIComponent(stepMatch[2]);
        const stored = await store.getRun(user.id, runId);
        if (!stored) throw new OnlineHttpError(404, 'run_not_found', '找不到这次测试。');
        const run = stored.run;
        const step = run.steps.find((candidate) => candidate.id === stepId);
        if (!step) throw new OnlineHttpError(404, 'step_not_found', '找不到这个测试步骤。');
        const capabilities = getAdapter(run.target.protocol).capabilities;
        if (step.result) {
          return json({ run: toPublicRun(run), report: buildReport(run, capabilities) });
        }
        if (run.status === 'cancelled' || run.status === 'completed' || run.status === 'partial') {
          throw new OnlineHttpError(409, 'run_closed', '这次测试已经结束，不能再执行步骤。');
        }
        if (run.steps.some((candidate) => candidate.ordinal < step.ordinal && !candidate.result)) {
          throw new OnlineHttpError(409, 'step_out_of_order', '请按顺序执行测试步骤。');
        }
        const body = await readJson(request);
        const apiKey = body.apiKey;
        if (typeof apiKey !== 'string' || !apiKey.trim()) {
          throw new OnlineHttpError(400, 'missing_api_key', '请填写 API Key。');
        }
        const runnerUrl = env.MST_RUNNER_URL;
        const runnerSecret = env.MST_RUNNER_SECRET;
        if (!runnerUrl || !runnerSecret) {
          throw new OnlineHttpError(503, 'runner_not_configured', '测试执行器还未配置。');
        }

        const startedAt = now().toISOString();
        const material = materializeStep(run, step);
        const payload: RunnerPayload = {
          protocol: run.target.protocol,
          baseUrl: run.target.baseUrl,
          model: run.target.model,
          input: material.input,
          apiKey: apiKey.trim(),
        };
        const runnerBody = JSON.stringify(payload);
        const runnerToken = issueRunnerToken(run.id, step.id, runnerBody, runnerSecret, now());
        let runnerResult: RunnerHttpResult;
        try {
          runnerResult = await invokeRunner({ url: runnerUrl, body: runnerBody, token: runnerToken });
        } catch (error) {
          if (error instanceof OnlineHttpError) throw error;
          throw new OnlineHttpError(502, 'runner_unavailable', '测试执行器暂时不可用。');
        }
        let stepResult;
        if (runnerResult.ok && runnerResult.invocation) {
          stepResult = evaluateInvocation(step, material, runnerResult.invocation, startedAt);
        } else if (!runnerResult.ok && runnerResult.error) {
          stepResult = evaluateFailure(step, runnerErrorFromPayload(runnerResult), startedAt);
        } else {
          throw new OnlineHttpError(502, 'runner_invalid_response', '测试执行器返回了不完整的结果。');
        }
        attachStepResult(run, step.id, stepResult, now());
        if (shouldAbortAfterStep(step, stepResult)) {
          markRemainingSkipped(run, step.ordinal + 1);
        }
        try {
          await store.saveRun(user.id, run, stored.version);
        } catch (error) {
          mapStoreError(error);
        }
        return json({ run: toPublicRun(run), report: buildReport(run, capabilities) });
      }

      const cancelMatch = /^\/api\/runs\/([^/]+)\/cancel$/.exec(path);
      if (cancelMatch && method === 'POST') {
        const runId = decodeURIComponent(cancelMatch[1]);
        const stored = await store.getRun(user.id, runId);
        if (!stored) throw new OnlineHttpError(404, 'run_not_found', '找不到这次测试。');
        const run = stored.run;
        cancelRun(run, now());
        try {
          await store.saveRun(user.id, run, stored.version);
        } catch (error) {
          mapStoreError(error);
        }
        return json({
          run: toPublicRun(run),
          report: buildReport(run, getAdapter(run.target.protocol).capabilities),
        });
      }

      const runMatch = /^\/api\/runs\/([^/]+)$/.exec(path);
      if (runMatch && method === 'GET') {
        const stored = await store.getRun(user.id, decodeURIComponent(runMatch[1]));
        if (!stored) throw new OnlineHttpError(404, 'run_not_found', '找不到这次测试。');
        return json({
          run: toPublicRun(stored.run),
          report: buildReport(stored.run, getAdapter(stored.run.target.protocol).capabilities),
        });
      }
      if (runMatch && method === 'DELETE') {
        const deleted = await store.deleteRun(user.id, decodeURIComponent(runMatch[1]));
        if (!deleted) throw new OnlineHttpError(404, 'run_not_found', '找不到这次测试。');
        return json({ ok: true });
      }

      return errorResponse(404, 'not_found', '接口不存在。');
    } catch (error) {
      if (error instanceof OnlineHttpError) {
        return errorResponse(error.status, error.code, error.message);
      }
      if (error instanceof OnlineStoreError) {
        try {
          mapStoreError(error);
        } catch (mapped) {
          if (mapped instanceof OnlineHttpError) {
            return errorResponse(mapped.status, mapped.code, mapped.message);
          }
        }
      }
      console.error('Unhandled online request error');
      return errorResponse(500, 'internal_error', '服务器内部错误。');
    }
  };
}
