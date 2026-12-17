import { asServiceError, looksLikeUnsupportedInput, ServiceError } from './errors.js';
import { getAdapter } from '../protocols/index.js';
import { materializeStep } from './suites.js';
import type {
  CapabilityResult,
  RunRecord,
  RunStep,
  RuntimePolicy,
  StepResult,
} from './types.js';

function preview(text: string, length = 200): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  return collapsed.length > length ? `${collapsed.slice(0, length)}…` : collapsed;
}

function capabilityForFailure(step: RunStep, error: ServiceError): CapabilityResult | undefined {
  if (!step.scenario.startsWith('modality.')) {
    return undefined;
  }
  if (
    error.kind === 'unsupported_input' ||
    (error.kind === 'http_bad_request' &&
      looksLikeUnsupportedInput(error.httpStatus ?? 400, error.message))
  ) {
    return {
      status: 'rejected',
      reason: 'The service explicitly reported that this input type is not supported.',
    };
  }
  return {
    status: 'inconclusive',
    reason: 'The request did not produce enough evidence to determine this input capability.',
  };
}

export async function executeStep(
  run: RunRecord,
  step: RunStep,
  apiKey: string,
  policy: RuntimePolicy,
): Promise<StepResult> {
  const startedAt = new Date().toISOString();
  const material = materializeStep(run, step);

  try {
    const adapter = getAdapter(run.target.protocol);
    const invocation = await adapter.invoke(material.input, run.target, apiKey, policy);
    const passed = material.check ? material.check(invocation.answerText) : null;
    let capability: CapabilityResult | undefined;
    if (material.capability) {
      capability = passed
        ? {
            status: 'supported',
            reason: 'The request was accepted and the deterministic content check passed.',
          }
        : {
            status: 'inconclusive',
            reason: 'The request was accepted but the deterministic content check did not pass.',
          };
    }

    return {
      status: 'completed',
      startedAt,
      finishedAt: new Date().toISOString(),
      metrics: invocation.metrics,
      ...(material.check
        ? {
            check: {
              passed,
              ...(material.expected !== undefined ? { expected: material.expected } : {}),
              observed: preview(invocation.answerText),
              method: material.checkMethod,
            },
          }
        : {}),
      ...(capability ? { capability } : {}),
      answerPreview: preview(invocation.answerText),
    };
  } catch (error) {
    const serviceError = asServiceError(error);
    const capability = capabilityForFailure(step, serviceError);
    return {
      status: serviceError.kind === 'timeout' ? 'timeout' : 'failed',
      startedAt,
      finishedAt: new Date().toISOString(),
      error: {
        kind: serviceError.kind,
        message: serviceError.message,
        ...(serviceError.httpStatus !== undefined ? { httpStatus: serviceError.httpStatus } : {}),
      },
      ...(capability ? { capability } : {}),
    };
  }
}

/** If the very first request cannot even reach or authenticate, later scenarios are meaningless. */
export function shouldAbortAfterStep(step: RunStep, result: StepResult): boolean {
  return step.ordinal === 1 && (result.status === 'failed' || result.status === 'timeout');
}
