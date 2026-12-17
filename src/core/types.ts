export const PROTOCOL_IDS = [
  'openai-chat',
  'openai-responses',
  'anthropic-messages',
  'gemini-generate-content',
] as const;

export type ProtocolId = (typeof PROTOCOL_IDS)[number];

export const MODALITIES = ['image', 'audio', 'video'] as const;
export type Modality = (typeof MODALITIES)[number];

export type SuiteId = 'quick' | 'full';

export const SCENARIO_IDS = [
  'text.basic',
  'cache.prefix',
  'text.long-output',
  'context.long',
  'modality.image',
  'modality.audio',
  'modality.video',
  'online.semantic',
] as const;

export type ScenarioId = (typeof SCENARIO_IDS)[number];

export interface TargetSnapshot {
  protocol: ProtocolId;
  baseUrl: string;
  model: string;
}

export interface StepDefinition {
  id: string;
  ordinal: number;
  scenario: ScenarioId;
  variant: string;
  label: string;
  /** Wait before invoking this step. Used by the cache warm-up step. */
  waitBeforeMs?: number;
}

export type StepStatus =
  | 'pending'
  | 'completed'
  | 'failed'
  | 'timeout'
  | 'skipped'
  | 'cancelled';

export type RunStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'partial'
  | 'cancelled';

export type ErrorKind =
  | 'invalid_input'
  | 'blocked_target'
  | 'insecure_transport'
  | 'timeout'
  | 'network'
  | 'http_auth'
  | 'http_rate_limit'
  | 'http_not_found'
  | 'http_bad_request'
  | 'http_server'
  | 'redirect'
  | 'unsupported_input'
  | 'protocol'
  | 'internal';

export type CapabilityStatus =
  | 'supported'
  | 'rejected'
  | 'inconclusive'
  | 'not_applicable'
  | 'not_tested';

export interface StepError {
  kind: ErrorKind;
  message: string;
  httpStatus?: number;
}

export interface CheckResult {
  passed: boolean | null;
  expected?: string;
  observed?: string;
  method: string;
}

export interface CapabilityResult {
  status: CapabilityStatus;
  reason?: string;
}

export interface InvocationMetrics {
  httpStatus: number;
  totalMs: number;
  ttfbMs: number | null;
  ttftMs: number | null;
  ttftAnswerMs: number | null;
  ttftReasoningMs: number | null;
  tpotMs: number | null;
  outputTokensPerSecond: number | null;
  streamed: boolean;
  finishReason: string | null;
  responseModel: string | null;
  rawUsage: Record<string, unknown> | null;
  inputTokens: number | null;
  inputTokensUncached: number | null;
  cacheReadInputTokens: number | null;
  cacheWriteInputTokens: number | null;
  outputTokens: number | null;
  cacheHitRate: number | null;
}

export interface InvocationResult {
  metrics: InvocationMetrics;
  answerText: string;
}

export interface StepResult {
  status: StepStatus;
  startedAt: string;
  finishedAt: string;
  metrics?: InvocationMetrics;
  check?: CheckResult;
  capability?: CapabilityResult;
  error?: StepError;
  answerPreview?: string;
}

export interface RunStep extends StepDefinition {
  result?: StepResult;
}

export interface RunRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  suite: SuiteId;
  suiteVersion: string;
  target: TargetSnapshot;
  seed: string;
  status: RunStatus;
  steps: RunStep[];
}

export interface PublicRunRecord extends Omit<RunRecord, 'seed'> {}

export interface RuntimePolicy {
  allowPrivateNetwork: boolean;
  allowInsecureHttp: boolean;
  /** null means all ports are allowed, subject to the other checks. */
  allowedPorts: number[] | null;
  timeoutMs: number;
  maxResponseBytes: number;
}

export interface ModelInputPart {
  type: 'text' | Modality;
  text?: string;
  mimeType?: string;
  dataBase64?: string;
}

export interface ModelInput {
  system?: string;
  /**
   * Stable leading content that may be cached by the provider.
   * The protocol adapter decides whether it needs an explicit cache marker.
   */
  cacheablePrefix?: string;
  parts: ModelInputPart[];
  maxOutputTokens: number;
}

export interface MaterializedStep {
  input: ModelInput;
  /** Null means there is no deterministic answer check for this step. */
  check?: (answer: string) => boolean;
  expected?: string;
  checkMethod: string;
  capability?: Modality;
}

export interface ProtocolCapabilities {
  id: ProtocolId;
  displayName: string;
  description: string;
  modalities: Modality[];
  supportsStreaming: boolean;
  cacheMode: 'auto' | 'explicit' | 'observable' | 'unknown';
}

export interface ProtocolAdapter {
  capabilities: ProtocolCapabilities;
  invoke(
    input: ModelInput,
    target: TargetSnapshot,
    apiKey: string,
    policy: RuntimePolicy,
  ): Promise<InvocationResult>;
}

export interface CreateRunBody {
  protocol: ProtocolId;
  baseUrl: string;
  model: string;
  suite: SuiteId;
}

export interface ExecuteStepBody {
  apiKey: string;
}
