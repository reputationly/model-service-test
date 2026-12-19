import { asServiceError } from '../core/errors.js';
import { buildReport } from '../core/report.js';
import {
  attachStepResult,
  cancelRun,
  createRunRecord,
  markRemainingSkipped,
  nextPendingStep,
  recomputeRunStatus,
} from '../core/runs.js';
import { evaluateFailure, evaluateInvocation, shouldAbortAfterStep } from '../core/runner.js';
import { materializeStep, SUITE_VERSION } from '../core/suites.js';
import {
  PROTOCOL_IDS,
  type CreateRunBody,
  type InvocationResult,
  type RunRecord,
  type RuntimePolicy,
  type StepResult,
  type SuiteId,
} from '../core/types.js';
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

const APP_NAME = '模型测试';
const APP_VERSION = '0.2.12';
const MAX_CLIENT_BODY_BYTES = 1024 * 1024;
const CLIENT_RESULT_STATUSES = new Set(['completed', 'failed', 'timeout', 'skipped', 'cancelled']);
const DEFAULT_OFFLINE_DOWNLOAD_URL = 'https://github.com/reputationly/model-service-test/releases/latest';

export type OnlineEnv = RunnerEnv & {
  MST_NEW_API_URL?: string;
  MST_SSO_SECRET?: string;
  MST_SESSION_SECRET?: string;
  MST_RUNNER_URL?: string;
  MST_RUNNER_SECRET?: string;
  MST_COOKIE_SECURE?: string;
  MST_ALLOWED_USER_IDS?: string;
  MST_ALLOW_ALL_USERS?: string;
  MST_OFFLINE_DOWNLOAD_URL?: string;
  MST_PUBLIC_ORIGIN?: string;
};

export interface RunnerHttpResult {
  ok: boolean;
  invocation?: InvocationResult;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isSuite(value: unknown): value is SuiteId {
  return value === 'quick' || value === 'full';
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

function allowedUserIds(env: OnlineEnv): Set<string> {
  return new Set(
    (env.MST_ALLOWED_USER_IDS ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

/**
 * Default is admins only. Set MST_ALLOWED_USER_IDS to a comma-separated list
 * (new-api user IDs) or set MST_ALLOW_ALL_USERS=1 to allow every logged-in user.
 */
function accessForUser(user: SessionUser, env: OnlineEnv): { allowed: boolean; mode: 'all' | 'allowlist' | 'admins' } {
  const ids = allowedUserIds(env);
  const allowAll = env.MST_ALLOW_ALL_USERS === '1' || ids.has('*');
  const mode: 'all' | 'allowlist' | 'admins' = allowAll ? 'all' : ids.size > 0 ? 'allowlist' : 'admins';
  return { allowed: allowAll || isAdmin(user) || ids.has(user.id), mode };
}

function requireAccess(user: SessionUser, env: OnlineEnv): void {
  if (!accessForUser(user, env).allowed) {
    throw new OnlineHttpError(403, 'not_invited', '当前在线测试为邀请制，你的 new-api 账号还没有测试资格。');
  }
}

function hostnameFrom(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

function assertSameOrigin(request: Request, env: OnlineEnv): void {
  if (!['POST', 'DELETE', 'PATCH', 'PUT'].includes(request.method)) return;
  const origin = request.headers.get('origin');
  if (!origin) return;
  let originHostname: string | null = null;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      originHostname = parsed.hostname.toLowerCase();
    }
  } catch {
    originHostname = null;
  }
  if (!originHostname) {
    throw new OnlineHttpError(403, 'bad_origin', '不接受跨站写请求。');
  }

  // EdgeOne can rewrite request.url to an internal host when the public request
  // arrives through a custom domain. Accept the public host supplied by the
  // proxy, an explicit configured origin, or the browser's same-origin hint.
  if (request.headers.get('sec-fetch-site') === 'same-origin') return;
  const allowedHosts = new Set<string>();
  const urlHostname = hostnameFrom(request.url);
  if (urlHostname) allowedHosts.add(urlHostname);
  for (const name of ['host', 'x-forwarded-host', 'x-original-host']) {
    const raw = request.headers.get(name);
    if (!raw) continue;
    const first = raw.split(',')[0]?.trim();
    const host = hostnameFrom(first ? `https://${first}` : null);
    if (host) allowedHosts.add(host);
  }
  const configuredHostname = hostnameFrom(env.MST_PUBLIC_ORIGIN);
  if (configuredHostname) allowedHosts.add(configuredHostname);
  if (!allowedHosts.has(originHostname)) {
    throw new OnlineHttpError(403, 'bad_origin', '不接受跨站写请求。');
  }
}

function validateCreateBody(value: unknown): CreateRunBody {
  if (!isRecord(value)) {
    throw new OnlineHttpError(400, 'invalid_body', '请求体不是有效的 JSON 对象。');
  }
  if (typeof value.protocol !== 'string' || !PROTOCOL_IDS.includes(value.protocol as (typeof PROTOCOL_IDS)[number])) {
    throw new OnlineHttpError(400, 'unsupported_protocol', '请选择受支持的接口协议。');
  }
  if (typeof value.baseUrl !== 'string' || !value.baseUrl.trim()) {
    throw new OnlineHttpError(400, 'missing_base_url', '请填写 API 地址。');
  }
  if (typeof value.model !== 'string' || !value.model.trim()) {
    throw new OnlineHttpError(400, 'missing_model', '请填写目标模型。');
  }
  if (!isSuite(value.suite)) {
    throw new OnlineHttpError(400, 'invalid_suite', '请选择快速体检或完整测试。');
  }
  if (value.baseUrl.length > 2048 || value.model.length > 256) {
    throw new OnlineHttpError(400, 'invalid_input', '接口地址或模型名过长。');
  }
  return { protocol: value.protocol as CreateRunBody['protocol'], baseUrl: value.baseUrl, model: value.model, suite: value.suite };
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  let text: string;
  try {
    text = await request.text();
  } catch {
    throw new OnlineHttpError(400, 'invalid_json', '请求体不是有效的 JSON。');
  }
  if (text.length > MAX_CLIENT_BODY_BYTES) {
    throw new OnlineHttpError(413, 'body_too_large', '请求体过大。');
  }
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!isRecord(parsed)) throw new Error('not an object');
    return parsed;
  } catch {
    throw new OnlineHttpError(400, 'invalid_json', '请求体不是有效的 JSON。');
  }
}

function onlineConfig(env: OnlineEnv) {
  const policy = runnerPolicyFromEnv(env);
  const newApiBase = env.MST_NEW_API_URL?.replace(/\/+$/, '');
  let offlineDownloadUrl: string | null = DEFAULT_OFFLINE_DOWNLOAD_URL;
  if (env.MST_OFFLINE_DOWNLOAD_URL !== undefined) {
    const configured = env.MST_OFFLINE_DOWNLOAD_URL.trim();
    if (!configured || configured.toLowerCase() === 'off') {
      offlineDownloadUrl = null;
    } else {
      try {
        const parsed = new URL(configured);
        offlineDownloadUrl = parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
      } catch {
        offlineDownloadUrl = null;
      }
    }
  }
  return {
    appName: APP_NAME,
    version: APP_VERSION,
    mode: 'online',
    suiteVersion: SUITE_VERSION,
    protocols: PROTOCOL_CAPABILITIES,
    features: {
      history: true,
      localHistory: true,
      quota: false,
      judge: false,
      adminCapabilities: false,
      login: true,
      sessions: true,
      invite: true,
    },
    offlineDownloadUrl,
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

const INPUT_SHAPE_POLICY: RuntimePolicy = {
  allowPrivateNetwork: true,
  allowInsecureHttp: true,
  allowedPorts: null,
  timeoutMs: 1,
  maxResponseBytes: 1,
};

/**
 * The browser owns the RunRecord. Never trust its step definitions: rebuild the
 * plan from the server's own builder using the supplied id/seed, then copy back
 * only the previously computed step results so the next step (or report) can
 * continue. The real egress policy is still enforced by the Runner.
 */
function reviveRun(value: unknown): RunRecord {
  if (!isRecord(value) || !isRecord(value.target)) {
    throw new OnlineHttpError(400, 'invalid_run', '测试状态不是有效的对象。');
  }
  const target = value.target;
  const protocol = target.protocol;
  if (typeof protocol !== 'string' || !PROTOCOL_IDS.includes(protocol as (typeof PROTOCOL_IDS)[number])) {
    throw new OnlineHttpError(400, 'invalid_run', '测试状态里的接口协议无效。');
  }
  if (typeof target.baseUrl !== 'string' || typeof target.model !== 'string' || !isSuite(value.suite)) {
    throw new OnlineHttpError(400, 'invalid_run', '测试状态里的目标信息无效。');
  }
  if (typeof value.id !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(value.id)) {
    throw new OnlineHttpError(400, 'invalid_run', '测试编号无效。');
  }
  if (typeof value.seed !== 'string' || !/^[0-9a-fA-F]{16,128}$/.test(value.seed)) {
    throw new OnlineHttpError(400, 'invalid_run', '测试种子无效。');
  }
  const createdAt = typeof value.createdAt === 'string' ? new Date(value.createdAt) : new Date(Number.NaN);
  if (Number.isNaN(createdAt.getTime())) {
    throw new OnlineHttpError(400, 'invalid_run', '测试创建时间无效。');
  }

  const capabilities = getAdapter(protocol as CreateRunBody['protocol']).capabilities;
  let run: RunRecord;
  try {
    run = createRunRecord(
      {
        protocol: protocol as CreateRunBody['protocol'],
        baseUrl: target.baseUrl,
        model: target.model,
        suite: value.suite,
      },
      capabilities,
      INPUT_SHAPE_POLICY,
      { id: value.id, seed: value.seed, now: createdAt },
    );
  } catch (error) {
    const mapped = asServiceError(error);
    throw new OnlineHttpError(400, mapped.kind, mapped.message);
  }

  // Only attach results to steps that exist in the server-authored plan. A
  // modified scenario/label/ordinal in the browser is ignored.
  if (Array.isArray(value.steps)) {
    for (const step of run.steps) {
      const clientStep = value.steps.find((candidate) => isRecord(candidate) && candidate.id === step.id);
      if (!isRecord(clientStep) || !isRecord(clientStep.result)) continue;
      if (typeof clientStep.result.status !== 'string' || !CLIENT_RESULT_STATUSES.has(clientStep.result.status)) {
        throw new OnlineHttpError(400, 'invalid_run', '测试状态里的步骤结果无效。');
      }
      step.result = clientStep.result as unknown as StepResult;
    }
  }
  recomputeRunStatus(run);
  return run;
}

function reportFor(run: RunRecord) {
  return buildReport(run, getAdapter(run.target.protocol).capabilities);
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
      assertSameOrigin(request, env);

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
        return redirect(url.searchParams.get('embed') === '1' ? '/?embed=1#/new' : '/#/new', {
          'set-cookie': buildSessionCookie(session, cookieSecure),
        });
      }

      if (path === '/api/auth/session' && method === 'GET') {
        const user = authenticate(request, env, now());
        if (!user) return errorResponse(401, 'unauthorized', '尚未登录。');
        return json({
          user: { id: user.id, role: user.role, isAdmin: isAdmin(user) },
          access: accessForUser(user, env),
        });
      }

      if (path === '/api/auth/logout' && method === 'POST') {
        return json({ ok: true }, 200, { 'set-cookie': clearSessionCookie(cookieSecure) });
      }

      const user = requireUser(request, env, now());

      if (path === '/api/test/start' && method === 'POST') {
        requireAccess(user, env);
        const input = validateCreateBody(await readJson(request));
        const capabilities = getAdapter(input.protocol).capabilities;
        let run: RunRecord;
        try {
          run = createRunRecord(input, capabilities, INPUT_SHAPE_POLICY);
        } catch (error) {
          const mapped = asServiceError(error);
          throw new OnlineHttpError(400, mapped.kind, mapped.message);
        }
        return json({ run, report: reportFor(run) }, 201);
      }

      if (path === '/api/test/step' && method === 'POST') {
        requireAccess(user, env);
        const body = await readJson(request);
        const run = reviveRun(body.run);
        const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
        if (!apiKey) throw new OnlineHttpError(400, 'missing_api_key', '请填写 API Key。');

        if (run.status === 'cancelled' || run.status === 'completed' || run.status === 'partial') {
          return json({ run, report: reportFor(run) });
        }
        const step = nextPendingStep(run);
        if (!step) return json({ run, report: reportFor(run) });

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
          apiKey,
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
        let stepResult: StepResult;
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
        return json({ run, report: reportFor(run) });
      }

      if (path === '/api/test/cancel' && method === 'POST') {
        requireAccess(user, env);
        const body = await readJson(request);
        const run = reviveRun(body.run);
        cancelRun(run, now());
        return json({ run, report: reportFor(run) });
      }

      return errorResponse(404, 'not_found', '接口不存在。');
    } catch (error) {
      if (error instanceof OnlineHttpError) {
        return errorResponse(error.status, error.code, error.message);
      }
      console.error('Unhandled online request error');
      return errorResponse(500, 'internal_error', '服务器内部错误。');
    }
  };
}
