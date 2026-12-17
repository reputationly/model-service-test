import { randomBytes, randomUUID } from 'node:crypto';
import type {
  CreateRunBody,
  ProtocolCapabilities,
  PublicRunRecord,
  RunRecord,
  RuntimePolicy,
  StepResult,
} from './types.js';
import { parseAndValidateBaseUrl } from './http.js';
import { buildSuitePlan, SUITE_VERSION } from './suites.js';

export interface CreateRunOptions {
  now?: Date;
  id?: string;
  seed?: string;
}

export function createRunRecord(
  input: CreateRunBody,
  capabilities: ProtocolCapabilities,
  policy: RuntimePolicy,
  options: CreateRunOptions = {},
): RunRecord {
  if (input.protocol !== capabilities.id) {
    throw new Error('Protocol capabilities do not match the requested protocol');
  }
  const model = input.model.trim();
  if (!model) {
    throw new Error('Model is required');
  }
  const baseUrl = input.baseUrl.trim().replace(/\/+$/, '');
  parseAndValidateBaseUrl(baseUrl, policy);
  const now = (options.now ?? new Date()).toISOString();
  return {
    id: options.id ?? randomUUID(),
    createdAt: now,
    updatedAt: now,
    suite: input.suite,
    suiteVersion: SUITE_VERSION,
    target: {
      protocol: input.protocol,
      baseUrl,
      model,
    },
    seed: options.seed ?? randomBytes(24).toString('hex'),
    status: 'pending',
    steps: buildSuitePlan(input.protocol, input.suite, capabilities).map((step) => ({ ...step })),
  };
}

export function toPublicRun(run: RunRecord): PublicRunRecord {
  const { seed: _seed, ...publicRun } = run;
  return publicRun;
}

export function markRemainingSkipped(run: RunRecord, fromOrdinal: number): void {
  for (const step of run.steps) {
    if (step.ordinal >= fromOrdinal && step.result?.status === 'pending') {
      step.result = undefined;
    }
    if (step.ordinal >= fromOrdinal && !step.result) {
      step.result = {
        status: 'skipped',
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      };
    }
  }
  recomputeRunStatus(run);
}

export function cancelRun(run: RunRecord, now = new Date()): void {
  if (run.steps.every((step) => step.result)) {
    return;
  }
  for (const step of run.steps) {
    if (!step.result) {
      step.result = {
        status: 'cancelled',
        startedAt: now.toISOString(),
        finishedAt: now.toISOString(),
      };
    } else if (step.result.status === 'pending') {
      step.result.status = 'cancelled';
    }
  }
  run.status = 'cancelled';
  run.updatedAt = now.toISOString();
}

export function recomputeRunStatus(run: RunRecord): void {
  const results = run.steps.map((step) => step.result);
  if (results.some((result) => result?.status === 'cancelled')) {
    run.status = 'cancelled';
    return;
  }
  if (results.some((result) => !result)) {
    run.status = results.some((result) => result !== undefined) ? 'running' : 'pending';
    return;
  }
  const bad = results.some(
    (result) => result?.status === 'failed' || result?.status === 'timeout' || result?.status === 'skipped',
  );
  const good = results.some((result) => result?.status === 'completed');
  run.status = bad ? 'partial' : 'completed';
}

export function attachStepResult(run: RunRecord, stepId: string, result: StepResult, now = new Date()): void {
  const step = run.steps.find((candidate) => candidate.id === stepId);
  if (!step) {
    throw new Error('Step not found');
  }
  step.result = result;
  run.updatedAt = now.toISOString();
  recomputeRunStatus(run);
}

export function nextPendingStep(run: RunRecord) {
  return run.steps.find((step) => !step.result);
}
