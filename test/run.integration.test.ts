import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ADAPTERS } from '../src/protocols/index.js';
import { buildReport } from '../src/core/report.js';
import { executeStep, shouldAbortAfterStep } from '../src/core/runner.js';
import {
  attachStepResult,
  cancelRun,
  createRunRecord,
  markRemainingSkipped,
} from '../src/core/runs.js';
import { materializeStep } from '../src/core/suites.js';
import type { RuntimePolicy } from '../src/core/types.js';
import { sseChunks, sseData, startMockServer } from './helpers.js';

const policy: RuntimePolicy = {
  allowPrivateNetwork: true,
  allowInsecureHttp: true,
  allowedPorts: null,
  timeoutMs: 5000,
  maxResponseBytes: 2 * 1024 * 1024,
};

test('a complete quick run produces performance, cache and modality evidence', async () => {
  const run = createRunRecord(
    { protocol: 'openai-chat', baseUrl: 'https://placeholder.example/v1', model: 'mock-model', suite: 'quick' },
    ADAPTERS['openai-chat'].capabilities,
    policy,
    { id: 'integration-run', seed: 'integration-seed', now: new Date('2026-01-01T00:00:00Z') },
  );
  const expectedAnswers = run.steps.map((step) => materializeStep(run, step).expected ?? '');
  const server = await startMockServer((_request, index) => ({
    headers: { 'content-type': 'text/event-stream' },
    delayMs: 5,
    chunks: sseChunks([
      sseData({
        model: 'mock-model',
        choices: [
          {
            delta: { content: expectedAnswers[index].slice(0, Math.max(1, Math.floor(expectedAnswers[index].length / 2))) },
          },
        ],
      }),
      sseData({
        model: 'mock-model',
        choices: [
          {
            delta: { content: expectedAnswers[index].slice(Math.max(1, Math.floor(expectedAnswers[index].length / 2))) },
            finish_reason: 'stop',
          },
        ],
      }),
      sseData({
        choices: [],
        usage: {
          prompt_tokens: index === 5 ? 100 : 20,
          completion_tokens: 2,
          prompt_tokens_details: { cached_tokens: index === 5 ? 75 : 0 },
        },
      }),
      sseData('[DONE]'),
    ]),
  }));
  try {
    run.target.baseUrl = `${server.url}/v1`;
    for (const step of run.steps) {
      const result = await executeStep(run, step, 'sk-integration', policy);
      attachStepResult(run, step.id, result);
      if (shouldAbortAfterStep(step, result)) {
        markRemainingSkipped(run, step.ordinal + 1);
        break;
      }
    }
    assert.equal(run.status, 'completed');
    assert.equal(server.requests.length, run.steps.length);

    const report = buildReport(run, ADAPTERS['openai-chat'].capabilities);
    assert.ok(report.summary.includes('缓存观测到命中'));
    assert.equal(report.cache.status, 'observed');
    assert.equal(report.cache.warm?.cacheReadInputTokens, 75);
    assert.equal(report.cache.warm?.cacheHitRate, 0.75);
    assert.equal(report.modalities.find((item) => item.modality === 'image')?.status, 'supported');
    assert.equal(report.modalities.find((item) => item.modality === 'audio')?.status, 'supported');
    assert.equal(report.modalities.find((item) => item.modality === 'video')?.status, 'not_applicable');

    const basic = report.performance.find((item) => item.scenario === 'text.basic');
    assert.ok(basic);
    assert.equal(basic.completedSamples, 3);
    assert.equal(basic.correctSamples, 3);
    assert.ok(basic.ttftMs);
    assert.equal(basic.ttftMs?.count, 3);
    assert.ok(basic.outputTokensPerSecond);

    const serialized = JSON.stringify(report);
    assert.equal(serialized.includes('sk-integration'), false);
    assert.equal(serialized.includes('integration-seed'), false);
  } finally {
    await server.close();
  }
});

test('a failed first request skips the rest and never sends the key to later steps', async () => {
  const run = createRunRecord(
    { protocol: 'openai-chat', baseUrl: 'https://placeholder.example/v1', model: 'mock-model', suite: 'quick' },
    ADAPTERS['openai-chat'].capabilities,
    policy,
    { id: 'failed-run', seed: 'failure-seed' },
  );
  const server = await startMockServer(() => ({
    statusCode: 401,
    headers: { 'content-type': 'application/json' },
    chunks: [JSON.stringify({ error: { message: 'invalid key' } })],
  }));
  try {
    run.target.baseUrl = `${server.url}/v1`;
    const first = run.steps[0];
    const result = await executeStep(run, first, 'secret-test-key', policy);
    attachStepResult(run, first.id, result);
    if (shouldAbortAfterStep(first, result)) {
      markRemainingSkipped(run, first.ordinal + 1);
    }
    assert.equal(result.status, 'failed');
    assert.equal(result.error?.kind, 'http_auth');
    assert.equal(run.status, 'partial');
    assert.ok(run.steps.slice(1).every((step) => step.result?.status === 'skipped'));
    assert.equal(server.requests.length, 1);
    assert.equal(JSON.stringify(run).includes('secret-test-key'), false);
  } finally {
    await server.close();
  }
});

test('cancelling a run marks pending steps cancelled and makes no request', () => {
  const run = createRunRecord(
    { protocol: 'openai-chat', baseUrl: 'https://placeholder.example/v1', model: 'mock-model', suite: 'quick' },
    ADAPTERS['openai-chat'].capabilities,
    policy,
    { id: 'cancelled-run', seed: 'cancel-seed' },
  );
  cancelRun(run);
  assert.equal(run.status, 'cancelled');
  assert.ok(run.steps.every((step) => step.result?.status === 'cancelled'));
});
