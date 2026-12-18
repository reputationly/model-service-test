import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ADAPTERS } from '../src/protocols/index.js';
import { createRunRecord } from '../src/core/runs.js';
import { materializeStep } from '../src/core/suites.js';
import type { RuntimePolicy } from '../src/core/types.js';
import {
  issueSessionToken,
  issueSsoToken,
  parseCookies,
  SESSION_COOKIE_NAME,
  verifySessionToken,
  verifySsoToken,
} from '../src/online/auth.js';
import { createOnlineHandler, type OnlineEnv, type RunnerCaller, type RunnerHttpResult } from '../src/online/handler.js';
import {
  handleRunnerRequest,
  issueRunnerToken,
  type RunnerPayload,
} from '../src/online/runner.js';
import { smartOpenAIChatResponse } from './smart-openai.js';
import { startMockServer } from './helpers.js';

const SECRETS = {
  sso: 'sso-secret-for-test',
  session: 'session-secret-for-test',
  runner: 'runner-secret-for-test',
};

const runnerPolicy: RuntimePolicy = {
  allowPrivateNetwork: true,
  allowInsecureHttp: true,
  allowedPorts: null,
  timeoutMs: 5000,
  maxResponseBytes: 2 * 1024 * 1024,
};

function onlineEnv(extra: Partial<OnlineEnv> = {}): OnlineEnv {
  return {
    MST_SSO_SECRET: SECRETS.sso,
    MST_SESSION_SECRET: SECRETS.session,
    MST_RUNNER_SECRET: SECRETS.runner,
    MST_RUNNER_URL: 'https://runner.example/api',
    MST_NEW_API_URL: 'https://newapi.example',
    MST_COOKIE_SECURE: '0',
    ...extra,
  };
}

function cookieFor(id: string, role = 0): string {
  const token = issueSessionToken({ id, role, status: 1 }, SECRETS.session);
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`;
}

function makeRequest(origin: string) {
  return (path: string, init: { method?: string; cookie?: string; body?: unknown; origin?: string } = {}) => {
    const headers: Record<string, string> = {};
    if (init.cookie) headers.cookie = init.cookie;
    if (init.origin) headers.origin = init.origin;
    return new Request(`${origin}${path}`, {
      method: init.method ?? 'GET',
      headers,
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
  };
}

test('SSO and session tokens verify claims, audience and expiry', () => {
  const now = new Date('2026-01-01T00:00:00Z');
  const sso = issueSsoToken({ id: '42', role: 10, status: 1 }, SECRETS.sso, now);
  assert.deepEqual(verifySsoToken(sso, SECRETS.sso, now), { id: '42', role: 10, status: 1 });
  assert.equal(verifySsoToken(sso, 'wrong', now), null);
  assert.equal(verifySsoToken(sso, SECRETS.sso, new Date('2026-01-01T00:02:01Z')), null);
  assert.equal(verifySsoToken(issueSsoToken({ id: '42', role: 10, status: 2 }, SECRETS.sso, now), SECRETS.sso, now), null);

  const session = issueSessionToken({ id: '42', role: 0, status: 1 }, SECRETS.session, now);
  assert.deepEqual(verifySessionToken(session, SECRETS.session, now), { id: '42', role: 0, status: 1 });
  assert.deepEqual(parseCookies(`a=1; ${SESSION_COOKIE_NAME}=${encodeURIComponent(session)}`)[SESSION_COOKIE_NAME], session);
});

test('Runner authenticates its service token and rejects tampering', async () => {
  const upstream = await startMockServer(smartOpenAIChatResponse);
  const run = createRunRecord(
    {
      protocol: 'openai-chat',
      baseUrl: `${upstream.url}/v1`,
      model: 'mock-model',
      suite: 'quick',
    },
    ADAPTERS['openai-chat'].capabilities,
    runnerPolicy,
    { id: 'runner-run', seed: '0123456789abcdef0123456789abcdef' },
  );
  const step = run.steps[0];
  const material = materializeStep(run, step);
  const payload: RunnerPayload = {
    protocol: 'openai-chat',
    baseUrl: run.target.baseUrl,
    model: 'mock-model',
    input: material.input,
    apiKey: 'sk-runner-secret',
  };
  try {
    const body = JSON.stringify(payload);
    const token = issueRunnerToken(run.id, step.id, body, SECRETS.runner);
    const request = new Request('https://runner.example/api', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body,
    });
    const response = await handleRunnerRequest(request, { MST_RUNNER_SECRET: SECRETS.runner }, { policy: runnerPolicy });
    assert.equal(response.status, 200);
    const result = (await response.json()) as {
      ok: boolean;
      invocation?: { answerText: string };
    };
    assert.equal(result.ok, true);
    assert.equal(result.invocation?.answerText, material.expected);
    assert.equal(JSON.stringify(result).includes('sk-runner-secret'), false);

    const tampered = body.replace('mock-model', 'other-model');
    const tamperedResponse = await handleRunnerRequest(
      new Request('https://runner.example/api', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
        body: tampered,
      }),
      { MST_RUNNER_SECRET: SECRETS.runner },
      { policy: runnerPolicy },
    );
    assert.equal(tamperedResponse.status, 401);

    const noToken = await handleRunnerRequest(
      new Request('https://runner.example/api', { method: 'POST', body }),
      { MST_RUNNER_SECRET: SECRETS.runner },
      { policy: runnerPolicy },
    );
    assert.equal(noToken.status, 401);

    const blockedPayload = { ...payload, baseUrl: 'http://127.0.0.1:1/v1' };
    const blockedBody = JSON.stringify(blockedPayload);
    const blockedToken = issueRunnerToken(run.id, step.id, blockedBody, SECRETS.runner);
    const blocked = await handleRunnerRequest(
      new Request('https://runner.example/api', {
        method: 'POST',
        headers: { authorization: `Bearer ${blockedToken}` },
        body: blockedBody,
      }),
      { MST_RUNNER_SECRET: SECRETS.runner },
      {
        policy: {
          allowPrivateNetwork: false,
          allowInsecureHttp: true,
          allowedPorts: null,
          timeoutMs: 1000,
          maxResponseBytes: 100000,
        },
      },
    );
    assert.equal(blocked.status, 200);
    const blockedResult = (await blocked.json()) as { ok: boolean; error?: { kind: string } };
    assert.equal(blockedResult.ok, false);
    assert.equal(blockedResult.error?.kind, 'blocked_target');
  } finally {
    await upstream.close();
  }
});

test('online flow is stateless, invite-gated and never stores a server-side run', async () => {
  const upstream = await startMockServer(smartOpenAIChatResponse);
  const env = onlineEnv({ MST_ALLOWED_USER_IDS: '42' });
  const runnerCalls: string[] = [];
  const invokeRunner: RunnerCaller = async ({ body, token }) => {
    assert.ok(token);
    const response = await handleRunnerRequest(
      new Request('https://runner.example/api', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
        body,
      }),
      { MST_RUNNER_SECRET: env.MST_RUNNER_SECRET },
      { policy: runnerPolicy },
    );
    assert.equal(response.status, 200);
    runnerCalls.push(body);
    return (await response.json()) as RunnerHttpResult;
  };
  const origin = 'https://test.example';
  const request = makeRequest(origin);
  try {
    const cookie = cookieFor('42');
    const otherCookie = cookieFor('43');
    let handler = createOnlineHandler({ env, invokeRunner });

    const configResponse = await handler(request('/api/config'));
    const config = (await configResponse.json()) as Record<string, any>;
    assert.equal(config.mode, 'online');
    assert.equal(config.features.login, true);
    assert.equal(config.features.localHistory, true);
    assert.equal(config.features.quota, false);
    assert.equal(config.features.adminCapabilities, false);
    assert.equal(config.loginUrl, 'https://newapi.example/api/model-test/start');
    assert.equal(
      config.offlineDownloadUrl,
      'https://github.com/reputationly/model-service-test/releases/latest',
    );

    const session = (await (await handler(request('/api/auth/session', { cookie }))).json()) as Record<string, any>;
    assert.equal(session.user.id, '42');
    assert.equal(session.access.allowed, true);
    assert.equal(session.access.mode, 'allowlist');
    const otherSession = (await (await handler(request('/api/auth/session', { cookie: otherCookie }))).json()) as Record<string, any>;
    assert.equal(otherSession.access.allowed, false);

    const login = await handler(request('/api/auth/login'));
    assert.equal(login.status, 302);
    assert.equal(login.headers.get('location'), 'https://newapi.example/api/model-test/start');

    const sso = issueSsoToken({ id: '42', role: 0, status: 1 }, SECRETS.sso);
    const callback = await handler(request(`/api/auth/callback?token=${encodeURIComponent(sso)}`));
    assert.equal(callback.status, 302);
    assert.ok((callback.headers.get('set-cookie') ?? '').startsWith(`${SESSION_COOKIE_NAME}=`));
    const embeddedCallback = await handler(
      request(`/api/auth/callback?token=${encodeURIComponent(sso)}&embed=1`),
    );
    assert.equal(embeddedCallback.status, 302);
    assert.equal(embeddedCallback.headers.get('location'), '/?embed=1#/new');

    const startBody = { protocol: 'openai-chat', baseUrl: `${upstream.url}/v1`, model: 'mock-model', suite: 'quick' };
    assert.equal((await handler(request('/api/test/start', { method: 'POST', body: startBody }))).status, 401);
    const wrongOrigin = await handler(
      request('/api/test/start', { method: 'POST', cookie, origin: 'https://evil.example', body: startBody }),
    );
    assert.equal(wrongOrigin.status, 403);
    const denied = await handler(
      request('/api/test/start', { method: 'POST', cookie: otherCookie, origin, body: startBody }),
    );
    assert.equal(denied.status, 403);
    assert.equal(((await denied.json()) as any).error.code, 'not_invited');

    const createdResponse = await handler(
      request('/api/test/start', { method: 'POST', cookie, origin, body: startBody }),
    );
    assert.equal(createdResponse.status, 201);
    const created = (await createdResponse.json()) as Record<string, any>;
    assert.equal(typeof created.run.seed, 'string');
    assert.equal(created.run.seed.length, 48);
    const originalLabel = created.run.steps[0].label;
    assert.equal(created.run.status, 'pending');

    // Tamper with the browser-owned plan; the server must rebuild its own plan.
    const tampered = structuredClone(created.run);
    tampered.steps[0].label = 'browser-tampered';
    tampered.steps[0].scenario = 'modality.video';

    // A brand-new handler instance must be able to continue from browser state alone.
    handler = createOnlineHandler({ env, invokeRunner });
    const stepResponse = await handler(
      request('/api/test/step', { method: 'POST', cookie, origin, body: { run: tampered, apiKey: 'sk-online-secret' } }),
    );
    assert.equal(stepResponse.status, 200);
    const firstStep = (await stepResponse.json()) as Record<string, any>;
    assert.equal(firstStep.run.steps[0].label, originalLabel);
    let run = firstStep.run;
    let report = firstStep.report;

    // Each step can come back from the browser; no server-side run ID lookup exists.
    let guard = 0;
    while (run.steps.some((step: { result?: unknown }) => !step.result)) {
      guard += 1;
      assert.ok(guard <= 20, 'test should terminate');
      const next = await handler(
        request('/api/test/step', { method: 'POST', cookie, origin, body: { run, apiKey: 'sk-online-secret' } }),
      );
      assert.equal(next.status, 200);
      const payload = (await next.json()) as Record<string, any>;
      run = payload.run;
      report = payload.report;
    }
    assert.equal(run.status, 'completed');
    assert.equal(report.cache.status, 'observed');
    assert.equal(runnerCalls.length, run.steps.length);
    assert.equal(JSON.stringify(report).includes('sk-online-secret'), false);
    assert.equal(JSON.stringify(run).includes('sk-online-secret'), false);

    const before = runnerCalls.length;
    const repeated = await handler(
      request('/api/test/step', { method: 'POST', cookie, origin, body: { run, apiKey: 'sk-online-secret' } }),
    );
    assert.equal(repeated.status, 200);
    assert.equal(runnerCalls.length, before);

    // Start is not a server-side quota gate: a browser can keep creating runs.
    const again = await handler(
      request('/api/test/start', { method: 'POST', cookie, origin, body: startBody }),
    );
    assert.equal(again.status, 201);
    const fresh = (await again.json()) as Record<string, any>;
    const beforeCancel = runnerCalls.length;
    const cancelled = await handler(
      request('/api/test/cancel', { method: 'POST', cookie, origin, body: { run: fresh.run } }),
    );
    assert.equal(cancelled.status, 200);
    const cancelledPayload = (await cancelled.json()) as Record<string, any>;
    assert.equal(cancelledPayload.run.status, 'cancelled');
    assert.equal(runnerCalls.length, beforeCancel);

    // History is only browser-owned, so the old server-side store endpoints are gone.
    assert.equal((await handler(request('/api/runs', { cookie }))).status, 404);
    assert.equal((await handler(request('/api/admin/capabilities', { cookie }))).status, 404);
  } finally {
    await upstream.close();
  }
});

test('offline download URL can be overridden from the EdgeOne environment and rejects unsafe schemes', async () => {
  const origin = 'https://test.example';
  const configured = createOnlineHandler({
    env: onlineEnv({ MST_OFFLINE_DOWNLOAD_URL: 'https://mirror.example/mst/latest.zip' }),
  });
  const config = (await (await configured(makeRequest(origin)('/api/config'))).json()) as Record<string, any>;
  assert.equal(config.offlineDownloadUrl, 'https://mirror.example/mst/latest.zip');

  for (const value of ['off', '', 'javascript:alert(1)', 'not a URL']) {
    const handler = createOnlineHandler({ env: onlineEnv({ MST_OFFLINE_DOWNLOAD_URL: value }) });
    const result = (await (await handler(makeRequest(origin)('/api/config'))).json()) as Record<string, any>;
    assert.equal(result.offlineDownloadUrl, null);
  }
});

test('same-origin check accepts the public custom domain after EdgeOne rewrites request.url', async () => {
  const handler = createOnlineHandler({ env: onlineEnv() });
  const post = (origin: string, extra: Record<string, string> = {}) =>
    new Request('https://internal-function.example/api/test/start', {
      method: 'POST',
      headers: { origin, ...extra },
    });

  const proxied = await handler(post('https://public.example', { 'x-forwarded-host': 'public.example' }));
  assert.equal(proxied.status, 401);
  const browserHint = await handler(post('https://public.example', { 'sec-fetch-site': 'same-origin' }));
  assert.equal(browserHint.status, 401);
  const evil = await handler(post('https://evil.example', { 'x-forwarded-host': 'public.example' }));
  assert.equal(evil.status, 403);
  const configured = createOnlineHandler({
    env: onlineEnv({ MST_PUBLIC_ORIGIN: 'https://public.example' }),
  });
  assert.equal((await configured(post('https://public.example'))).status, 401);
});

test('default access is admins only, allowlist IDs work, and an explicit allow-all opens it', async () => {
  const upstream = await startMockServer(smartOpenAIChatResponse);
  const origin = 'https://test.example';
  const request = makeRequest(origin);
  try {
    const defaultHandler = createOnlineHandler({ env: onlineEnv() });
    const userCookie = cookieFor('43');
    const adminCookie = cookieFor('1', 10);

    const adminSession = (await (await defaultHandler(request('/api/auth/session', { cookie: adminCookie }))).json()) as any;
    assert.equal(adminSession.access.allowed, true);
    const userSession = (await (await defaultHandler(request('/api/auth/session', { cookie: userCookie }))).json()) as any;
    assert.equal(userSession.access.allowed, false);
    assert.equal(userSession.access.mode, 'admins');

    const startBody = { protocol: 'openai-chat', baseUrl: `${upstream.url}/v1`, model: 'mock-model', suite: 'quick' };
    const adminStart = await defaultHandler(
      request('/api/test/start', { method: 'POST', cookie: adminCookie, origin, body: startBody }),
    );
    assert.equal(adminStart.status, 201);
    const denied = await defaultHandler(
      request('/api/test/start', { method: 'POST', cookie: userCookie, origin, body: startBody }),
    );
    assert.equal(denied.status, 403);

    const allowAllHandler = createOnlineHandler({ env: onlineEnv({ MST_ALLOW_ALL_USERS: '1' }) });
    const openSession = (await (await allowAllHandler(request('/api/auth/session', { cookie: userCookie }))).json()) as any;
    assert.equal(openSession.access.allowed, true);
    assert.equal(openSession.access.mode, 'all');

    const allowlistHandler = createOnlineHandler({ env: onlineEnv({ MST_ALLOWED_USER_IDS: '43,44' }) });
    const allowSession = (await (await allowlistHandler(request('/api/auth/session', { cookie: userCookie }))).json()) as any;
    assert.equal(allowSession.access.allowed, true);
    assert.equal(allowSession.access.mode, 'allowlist');
  } finally {
    await upstream.close();
  }
});
