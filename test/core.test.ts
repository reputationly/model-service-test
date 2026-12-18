import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ADAPTERS } from '../src/protocols/index.js';
import { buildReport } from '../src/core/report.js';
import { attachStepResult, createRunRecord } from '../src/core/runs.js';
import { buildSuitePlan, materializeStep } from '../src/core/suites.js';
import type { RunRecord, RuntimePolicy, StepResult } from '../src/core/types.js';

const policy: RuntimePolicy = {
  allowPrivateNetwork: true,
  allowInsecureHttp: true,
  allowedPorts: null,
  timeoutMs: 2000,
  maxResponseBytes: 1024 * 1024,
};

function testRun(protocol: 'openai-chat' | 'gemini-generate-content' = 'openai-chat', suite: 'quick' | 'full' = 'quick'): RunRecord {
  return createRunRecord(
    {
      protocol,
      baseUrl: 'https://example.com/v1',
      model: 'mock-model',
      suite,
    },
    ADAPTERS[protocol].capabilities,
    policy,
    { id: 'run-test', seed: 'fixed-seed', now: new Date('2026-01-01T00:00:00Z') },
  );
}

test('suite includes text, cache warmup and all modalities supported by the protocol', () => {
  const openaiQuick = buildSuitePlan(
    'openai-chat',
    'quick',
    ADAPTERS['openai-chat'].capabilities,
  );
  assert.equal(openaiQuick.length, 8);
  assert.ok(openaiQuick.some((step) => step.id === 'cache.prefix:cold'));
  const warm = openaiQuick.find((step) => step.id === 'cache.prefix:warm');
  assert.ok(warm?.waitBeforeMs && warm.waitBeforeMs > 0);
  assert.ok(openaiQuick.some((step) => step.scenario === 'modality.image'));
  assert.ok(openaiQuick.some((step) => step.scenario === 'modality.audio'));
  assert.ok(!openaiQuick.some((step) => step.scenario === 'modality.video'));

  const openaiFull = buildSuitePlan(
    'openai-chat',
    'full',
    ADAPTERS['openai-chat'].capabilities,
  );
  assert.equal(openaiFull.length, 10);
  assert.ok(openaiFull.some((step) => step.scenario === 'text.long-output'));
  assert.ok(openaiFull.some((step) => step.scenario === 'context.long'));

  const geminiQuick = buildSuitePlan(
    'gemini-generate-content',
    'quick',
    ADAPTERS['gemini-generate-content'].capabilities,
  );
  assert.equal(geminiQuick.length, 9);
  assert.ok(geminiQuick.some((step) => step.scenario === 'modality.video'));
});

test('all answer steps leave token budget for hidden reasoning before the visible answer', () => {
  const run = testRun('openai-chat', 'full');
  for (const step of run.steps) {
    const material = materializeStep(run, step);
    assert.ok(
      material.input.maxOutputTokens >= 1024,
      `${step.scenario}/${step.variant} has too little output budget`,
    );
  }
});

test('random test material is deterministic for a run and differs between samples', () => {
  const run = testRun();
  const first = run.steps.find((step) => step.variant === 'sample-1' && step.scenario === 'text.basic');
  const second = run.steps.find((step) => step.variant === 'sample-2' && step.scenario === 'text.basic');
  assert.ok(first && second);
  const a = materializeStep(run, first);
  const aAgain = materializeStep(run, first);
  const b = materializeStep(run, second);
  assert.equal(a.expected, aAgain.expected);
  assert.notEqual(a.expected, b.expected);
  assert.equal(a.check?.(a.expected ?? ''), true);
  assert.equal(a.check?.('definitely-wrong'), false);
});

test('cache steps share one random prefix but ask different facts', () => {
  const run = testRun();
  const cold = run.steps.find((step) => step.id === 'cache.prefix:cold');
  const warm = run.steps.find((step) => step.id === 'cache.prefix:warm');
  assert.ok(cold && warm);
  const coldMaterial = materializeStep(run, cold);
  const warmMaterial = materializeStep(run, warm);
  assert.equal(coldMaterial.input.cacheablePrefix, warmMaterial.input.cacheablePrefix);
  assert.notEqual(coldMaterial.expected, warmMaterial.expected);
  assert.ok(coldMaterial.expected);
  assert.ok(warmMaterial.expected);
  assert.ok(coldMaterial.input.cacheablePrefix?.includes(coldMaterial.expected ?? ''));
  assert.ok(warmMaterial.input.cacheablePrefix?.includes(warmMaterial.expected ?? ''));
  assert.notEqual(
    coldMaterial.input.parts.find((part) => part.type === 'text')?.text,
    warmMaterial.input.parts.find((part) => part.type === 'text')?.text,
  );
  assert.equal(coldMaterial.input.cacheablePrefix?.length !== undefined && (coldMaterial.input.cacheablePrefix?.length ?? 0) > 5000, true);
});

test('modality materials include real media and deterministic checks', () => {
  const run = testRun();
  for (const scenario of ['modality.image', 'modality.audio'] as const) {
    const step = run.steps.find((candidate) => candidate.scenario === scenario);
    assert.ok(step);
    const material = materializeStep(run, step);
    assert.equal(material.capability, scenario.split('.')[1]);
    const media = material.input.parts.find((part) => part.type !== 'text');
    assert.ok(media?.dataBase64 && media.dataBase64.length > 100);
    assert.ok(material.expected);
    assert.equal(material.check?.(material.expected ?? ''), true);
    assert.equal(material.check?.('0,0'), false);
  }

  const geminiRun = testRun('gemini-generate-content');
  const video = geminiRun.steps.find((step) => step.scenario === 'modality.video');
  assert.ok(video);
  const material = materializeStep(geminiRun, video);
  assert.equal(material.capability, 'video');
  assert.equal(material.input.parts.find((part) => part.type === 'video')?.mimeType, 'video/mp4');
  assert.equal(material.check?.(material.expected ?? ''), true);
});

test('report has independent performance and modality sections and no fabricated total score', () => {
  const run = testRun();
  const warmup = run.steps.find((step) => step.variant === 'warmup');
  const sample = run.steps.find((step) => step.variant === 'sample-1' && step.scenario === 'text.basic');
  assert.ok(warmup && sample);
  const result = (value: number): StepResult => ({
    status: 'completed',
    startedAt: '2026-01-01T00:00:00Z',
    finishedAt: '2026-01-01T00:00:01Z',
    metrics: {
      httpStatus: 200,
      totalMs: value,
      ttfbMs: value / 2,
      ttftMs: value / 3,
      ttftAnswerMs: value / 3,
      ttftReasoningMs: null,
      tpotMs: 4,
      outputTokensPerSecond: 30,
      streamed: true,
      finishReason: 'stop',
      responseModel: 'mock',
      rawUsage: null,
      inputTokens: 10,
      inputTokensUncached: 10,
      cacheReadInputTokens: 0,
      cacheWriteInputTokens: null,
      outputTokens: 3,
      cacheHitRate: 0,
    },
    check: { passed: true, expected: 'x', observed: 'x', method: 'code_contained' },
    answerPreview: 'x',
  });
  attachStepResult(run, warmup.id, result(1000));
  attachStepResult(run, sample.id, result(300));
  const report = buildReport(run, ADAPTERS['openai-chat'].capabilities);
  const basic = report.performance.find((item) => item.scenario === 'text.basic');
  assert.ok(basic);
  assert.equal(basic.plannedSamples, 3);
  assert.equal(basic.completedSamples, 1);
  assert.equal(basic.correctSamples, 1);
  assert.equal(basic.ttftMs?.median, 100);
  assert.equal(report.modalities.find((item) => item.modality === 'video')?.status, 'not_applicable');
  assert.equal(report.cache.status, 'not_completed');
  assert.ok(report.notes.some((note) => note.includes('不是纯模型推理速度')));
  assert.equal('score' in report, false);
});
