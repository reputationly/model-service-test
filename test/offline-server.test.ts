import assert from 'node:assert/strict';
import { readFile, readdir, rm } from 'node:fs/promises';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createOfflineServer } from '../src/offline/server.js';
import type { RuntimePolicy } from '../src/core/types.js';
import { smartOpenAIChatResponse } from './smart-openai.js';
import { startMockServer } from './helpers.js';

const policy: RuntimePolicy = {
  allowPrivateNetwork: true,
  allowInsecureHttp: true,
  allowedPorts: null,
  timeoutMs: 5000,
  maxResponseBytes: 2 * 1024 * 1024,
};

async function json(response: Response) {
  return (await response.json()) as Record<string, any>;
}

test('offline API can create, run and report a test without persisting API keys', async () => {
  const mock = await startMockServer(smartOpenAIChatResponse);
  const dataDirectory = await mkdtemp(path.join(tmpdir(), 'mst-offline-test-'));
  const instance = await createOfflineServer({
    dataDirectory,
    webDirectory: path.resolve('web'),
    policy,
  });
  try {
    const config = await json(await fetch(`${instance.url}/api/config`));
    assert.equal(config.mode, 'offline');
    assert.equal(config.features.quota, false);
    assert.equal(config.protocols.length, 4);
    assert.equal('offlineDownloadUrl' in config, false);

    const page = await fetch(`${instance.url}/`);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes('模型测试'));

    const invalid = await fetch(`${instance.url}/api/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ protocol: 'openai-chat', baseUrl: 'file:///etc/passwd', model: 'm', suite: 'quick' }),
    });
    assert.equal(invalid.status, 400);

    const created = await json(
      await fetch(`${instance.url}/api/runs`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          protocol: 'openai-chat',
          baseUrl: `${mock.url}/v1`,
          model: 'mock-model',
          suite: 'quick',
        }),
      }),
    );
    assert.equal(created.run.seed, undefined);
    assert.equal(created.run.status, 'pending');
    const runId = created.run.id as string;

    const outOfOrder = await fetch(
      `${instance.url}/api/runs/${encodeURIComponent(runId)}/steps/${encodeURIComponent(created.run.steps[1].id)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ apiKey: 'sk-offline-test' }),
      },
    );
    assert.equal(outOfOrder.status, 409);

    let run = created.run;
    let report = created.report;
    while (run.steps.some((step: { result?: unknown }) => !step.result)) {
      const step = run.steps.find((candidate: { result?: unknown }) => !candidate.result);
      const response = await fetch(
        `${instance.url}/api/runs/${encodeURIComponent(runId)}/steps/${encodeURIComponent(step.id)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ apiKey: 'sk-offline-test' }),
        },
      );
      assert.equal(response.status, 200);
      const updated = await json(response);
      run = updated.run;
      report = updated.report;
    }

    assert.equal(run.status, 'completed');
    assert.equal(report.cache.status, 'observed');
    assert.equal(report.modalities.find((item: { modality: string }) => item.modality === 'image').status, 'supported');
    assert.equal(report.modalities.find((item: { modality: string }) => item.modality === 'audio').status, 'supported');
    assert.equal(report.modalities.find((item: { modality: string }) => item.modality === 'video').status, 'not_applicable');

    const firstRequestCount = mock.requests.length;
    const idempotent = await json(
      await fetch(
        `${instance.url}/api/runs/${encodeURIComponent(runId)}/steps/${encodeURIComponent(run.steps[0].id)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ apiKey: 'sk-offline-test' }),
        },
      ),
    );
    assert.equal(idempotent.run.status, 'completed');
    assert.equal(mock.requests.length, firstRequestCount);

    const list = await json(await fetch(`${instance.url}/api/runs`));
    assert.equal(list.runs.length, 1);
    assert.equal(list.runs[0].id, runId);
    assert.equal(list.runs[0].status, 'completed');
    assert.equal(JSON.stringify(list).includes('sk-offline-test'), false);

    const files = await readdir(path.join(dataDirectory, 'runs'));
    for (const file of files) {
      const contents = await readFile(path.join(dataDirectory, 'runs', file), 'utf8');
      assert.equal(contents.includes('sk-offline-test'), false);
    }

    const deleted = await fetch(`${instance.url}/api/runs/${encodeURIComponent(runId)}`, { method: 'DELETE' });
    assert.equal(deleted.status, 200);
    const missing = await fetch(`${instance.url}/api/runs/${encodeURIComponent(runId)}`);
    assert.equal(missing.status, 404);
  } finally {
    await instance.close();
    await mock.close();
    await rm(dataDirectory, { recursive: true, force: true });
  }
});

test('offline desktop quit endpoint only accepts the local page', async () => {
  const dataDirectory = await mkdtemp(path.join(tmpdir(), 'mst-quit-test-'));
  let quitCalls = 0;
  const instance = await createOfflineServer({
    dataDirectory,
    webDirectory: path.resolve('web'),
    policy,
    onQuit: () => {
      quitCalls += 1;
    },
  });
  try {
    const rejected = await fetch(`${instance.url}/api/app/quit`, {
      method: 'POST',
      headers: { origin: 'https://evil.example' },
    });
    assert.equal(rejected.status, 403);
    assert.equal(quitCalls, 0);

    const accepted = await fetch(`${instance.url}/api/app/quit`, {
      method: 'POST',
      headers: { origin: instance.url },
    });
    assert.equal(accepted.status, 200);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(quitCalls, 1);
  } finally {
    await instance.close();
    await rm(dataDirectory, { recursive: true, force: true });
  }
});
