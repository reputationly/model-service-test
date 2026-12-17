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
import { decryptSecret, encryptSecret } from '../src/online/crypto.js';
import {
  handleRunnerRequest,
  issueRunnerToken,
  type RunnerPayload,
} from '../src/online/runner.js';
import { MemoryOnlineStore } from '../src/online/store.js';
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
    { id: 'runner-run', seed: 'runner-seed' },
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

test('online flow uses new-api SSO, memory quota, runner and per-user reports', async () => {
  const upstream = await startMockServer(smartOpenAIChatResponse);
  const env = onlineEnv();
  const store = new MemoryOnlineStore();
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
  const handler = createOnlineHandler({ env, store, invokeRunner });
  const origin = 'https://test.example';
  const request = (path: string, init: { method?: string; cookie?: string; body?: unknown; origin?: string } = {}) => {
    const headers: Record<string, string> = {};
    if (init.cookie) headers.cookie = init.cookie;
    if (init.origin) headers.origin = init.origin;
    return new Request(`${origin}${path}`, {
      method: init.method ?? 'GET',
      headers,
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
  };
  try {
    const configResponse = await handler(request('/api/config'));
    const config = (await configResponse.json()) as Record<string, any>;
    assert.equal(config.mode, 'online');
    assert.equal(config.features.login, true);
    assert.equal(config.loginUrl, 'https://newapi.example/api/model-test/start');

    const login = await handler(request('/api/auth/login'));
    assert.equal(login.status, 302);
    assert.equal(login.headers.get('location'), 'https://newapi.example/api/model-test/start');

    const sso = issueSsoToken({ id: '42', role: 0, status: 1 }, SECRETS.sso);
    const callback = await handler(request(`/api/auth/callback?token=${encodeURIComponent(sso)}`));
    assert.equal(callback.status, 302);
    const setCookie = callback.headers.get('set-cookie') ?? '';
    assert.ok(setCookie.startsWith(`${SESSION_COOKIE_NAME}=`));
    const cookie = setCookie.split(';')[0];
    assert.equal(JSON.stringify(await (await handler(request('/api/auth/session', { cookie }))).json()).includes('isAdmin":false'), true);

    const noAuth = await handler(request('/api/runs'));
    assert.equal(noAuth.status, 401);
    const wrongOrigin = await handler(
      request('/api/runs', {
        method: 'POST',
        cookie,
        origin: 'https://evil.example',
        body: { protocol: 'openai-chat', baseUrl: `${upstream.url}/v1`, model: 'mock-model', suite: 'quick' },
      }),
    );
    assert.equal(wrongOrigin.status, 403);

    const create = await handler(
      request('/api/runs', {
        method: 'POST',
        cookie,
        origin,
        body: { protocol: 'openai-chat', baseUrl: `${upstream.url}/v1`, model: 'mock-model', suite: 'quick' },
      }),
    );
    assert.equal(create.status, 201);
    const created = (await create.json()) as Record<string, any>;
    const runId = created.run.id as string;
    assert.equal(created.run.seed, undefined);

    const second = await handler(
      request('/api/runs', {
        method: 'POST',
        cookie,
        origin,
        body: { protocol: 'openai-chat', baseUrl: `${upstream.url}/v1`, model: 'mock-model', suite: 'quick' },
      }),
    );
    assert.equal(second.status, 429);

    let run = created.run;
    let report = created.report;
    while (run.steps.some((step: { result?: unknown }) => !step.result)) {
      const step = run.steps.find((candidate: { result?: unknown }) => !candidate.result);
      const response = await handler(
        request(`/api/runs/${encodeURIComponent(runId)}/steps/${encodeURIComponent(step.id)}`, {
          method: 'POST',
          cookie,
          origin,
          body: { apiKey: 'sk-online-secret' },
        }),
      );
      assert.equal(response.status, 200);
      const payload = (await response.json()) as Record<string, any>;
      run = payload.run;
      report = payload.report;
    }
    assert.equal(run.status, 'completed');
    assert.equal(report.cache.status, 'observed');
    assert.equal(runnerCalls.length, run.steps.length);
    assert.equal(JSON.stringify(report).includes('sk-online-secret'), false);

    const lastStep = run.steps[0];
    const before = runnerCalls.length;
    const idempotent = await handler(
      request(`/api/runs/${encodeURIComponent(runId)}/steps/${encodeURIComponent(lastStep.id)}`, {
        method: 'POST',
        cookie,
        origin,
        body: { apiKey: 'sk-online-secret' },
      }),
    );
    assert.equal(idempotent.status, 200);
    assert.equal(runnerCalls.length, before);

    const otherSession = issueSessionToken({ id: '43', role: 0, status: 1 }, SECRETS.session);
    const otherCookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(otherSession)}`;
    const otherRead = await handler(request(`/api/runs/${encodeURIComponent(runId)}`, { cookie: otherCookie }));
    assert.equal(otherRead.status, 404);

    const history = (await (await handler(request('/api/runs', { cookie }))).json()) as Record<string, any>;
    assert.equal(history.runs.length, 1);
    assert.equal(history.runs[0].status, 'completed');

    const remove = await handler(request(`/api/runs/${encodeURIComponent(runId)}`, { method: 'DELETE', cookie }));
    assert.equal(remove.status, 200);
  } finally {
    await upstream.close();
  }
});

test('admin capabilities are admin-only and their API keys are encrypted at rest', async () => {
  const configKey = Buffer.alloc(32, 7).toString('base64');
  const env = onlineEnv({ MST_CONFIG_KEY: configKey });
  const store = new MemoryOnlineStore();
  const handler = createOnlineHandler({ env, store });
  const origin = 'https://test.example';
  const adminSession = issueSessionToken({ id: '1', role: 10, status: 1 }, SECRETS.session);
  const userSession = issueSessionToken({ id: '2', role: 0, status: 1 }, SECRETS.session);
  const adminCookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(adminSession)}`;
  const userCookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(userSession)}`;
  const request = (path: string, init: { method?: string; cookie?: string; body?: unknown } = {}) =>
    new Request(`${origin}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        ...(init.cookie ? { cookie: init.cookie } : {}),
        ...(init.method && init.method !== 'GET' ? { origin } : {}),
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });

  const denied = await handler(
    request('/api/admin/capabilities', { method: 'POST', cookie: userCookie, body: {} }),
  );
  assert.equal(denied.status, 403);

  const created = await handler(
    request('/api/admin/capabilities', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        label: '语义评审',
        protocol: 'openai-chat',
        baseUrl: 'https://judge.example/v1',
        model: 'judge-model',
        apiKey: 'sk-judge-secret-1234',
        timeoutMs: 20000,
        maxOutputTokens: 128,
        enabled: true,
      },
    }),
  );
  assert.equal(created.status, 201);
  const createdPayload = (await created.json()) as { capability: Record<string, any> };
  assert.equal(createdPayload.capability.secretHint, '••••1234');
  assert.equal(JSON.stringify(createdPayload).includes('sk-judge-secret'), false);
  assert.equal(createdPayload.capability.encryptedSecret, undefined);
  const id = createdPayload.capability.id as string;
  const stored = await store.getCapability(id);
  assert.ok(stored);
  assert.notEqual(stored.encryptedSecret, 'sk-judge-secret-1234');
  assert.equal(decryptSecret(stored.encryptedSecret, configKey), 'sk-judge-secret-1234');

  const updated = await handler(
    request(`/api/admin/capabilities/${encodeURIComponent(id)}`, {
      method: 'PUT',
      cookie: adminCookie,
      body: {
        label: '语义评审（新版）',
        protocol: 'openai-chat',
        baseUrl: 'https://judge.example/v1',
        model: 'judge-model-2',
        timeoutMs: 25000,
        maxOutputTokens: 64,
        enabled: false,
      },
    }),
  );
  assert.equal(updated.status, 200);
  const updatedStored = await store.getCapability(id);
  assert.equal(updatedStored?.model, 'judge-model-2');
  assert.equal(updatedStored?.enabled, false);
  assert.equal(decryptSecret(updatedStored?.encryptedSecret, configKey), 'sk-judge-secret-1234');

  const list = (await (await handler(request('/api/admin/capabilities', { cookie: adminCookie }))).json()) as {
    capabilities: Array<Record<string, unknown>>;
  };
  assert.equal(list.capabilities.length, 1);
  assert.equal(JSON.stringify(list).includes('sk-judge-secret'), false);
  assert.equal(list.capabilities[0].secretHint, '••••1234');

  const removed = await handler(
    request(`/api/admin/capabilities/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      cookie: adminCookie,
    }),
  );
  assert.equal(removed.status, 200);
  assert.equal(await store.getCapability(id), null);
});

test('AES-GCM rejects a tampered envelope and a wrong key', () => {
  const key = Buffer.alloc(32, 3).toString('base64');
  const wrongKey = Buffer.alloc(32, 4).toString('base64');
  const envelope = encryptSecret('secret-value', key);
  assert.equal(decryptSecret(envelope, key), 'secret-value');
  assert.throws(() => decryptSecret(envelope, wrongKey));
  assert.throws(() =>
    decryptSecret({ ...envelope, ciphertext: Buffer.from('tampered!!!').toString('base64') }, key),
  );
});
