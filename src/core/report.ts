import type {
  CapabilityStatus,
  InvocationMetrics,
  Modality,
  ProtocolCapabilities,
  RunRecord,
  RunStep,
  ScenarioId,
  SuiteId,
} from './types.js';

export interface MetricRange {
  count: number;
  median: number;
  min: number;
  max: number;
}

export interface ScenarioReport {
  scenario: ScenarioId;
  label: string;
  plannedSamples: number;
  completedSamples: number;
  correctSamples: number;
  checkedSamples: number;
  ttftMs: MetricRange | null;
  ttftAnswerMs: MetricRange | null;
  tpotMs: MetricRange | null;
  outputTokensPerSecond: MetricRange | null;
  totalMs: MetricRange | null;
}

export interface CacheRoundReport {
  stepId: string;
  completed: boolean;
  inputTokens: number | null;
  cacheReadInputTokens: number | null;
  cacheWriteInputTokens: number | null;
  cacheHitRate: number | null;
  errorKind: string | null;
}

export interface CacheReport {
  status: 'observed' | 'not_observed' | 'not_observable' | 'not_completed' | 'not_applicable';
  message: string;
  cold: CacheRoundReport | null;
  warm: CacheRoundReport | null;
}

export interface ModalityReport {
  modality: Modality;
  status: CapabilityStatus;
  reason: string;
}

export interface TestReport {
  schemaVersion: '1';
  summary: string;
  runId: string;
  suite: SuiteId;
  suiteVersion: string;
  target: RunRecord['target'];
  createdAt: string;
  finishedAt: string;
  performance: ScenarioReport[];
  cache: CacheReport;
  modalities: ModalityReport[];
  notes: string[];
  steps: RunStep[];
}

function valuesByMetric(
  steps: RunStep[],
  getter: (metrics: InvocationMetrics) => number | null,
): number[] {
  const values: number[] = [];
  for (const step of steps) {
    if (step.result?.status !== 'completed' || !step.result.metrics) continue;
    const value = getter(step.result.metrics);
    if (value !== null && Number.isFinite(value)) {
      values.push(value);
    }
  }
  return values;
}

function range(values: number[]): MetricRange | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? (sorted[middle - 1] + sorted[middle]) / 2
      : sorted[middle];
  return {
    count: sorted.length,
    median: Math.round(median * 100) / 100,
    min: Math.round(sorted[0] * 100) / 100,
    max: Math.round(sorted[sorted.length - 1] * 100) / 100,
  };
}

function scenarioReport(run: RunRecord, scenario: ScenarioId, label: string): ScenarioReport {
  const steps = run.steps.filter(
    (step) => step.scenario === scenario && step.variant !== 'warmup',
  );
  const completed = steps.filter((step) => step.result?.status === 'completed');
  const checked = completed.filter((step) => typeof step.result?.check?.passed === 'boolean');
  const correct = checked.filter((step) => step.result?.check?.passed === true);
  return {
    scenario,
    label,
    plannedSamples: steps.length,
    completedSamples: completed.length,
    correctSamples: correct.length,
    checkedSamples: checked.length,
    ttftMs: range(valuesByMetric(completed, (metrics) => metrics.ttftMs)),
    ttftAnswerMs: range(valuesByMetric(completed, (metrics) => metrics.ttftAnswerMs)),
    tpotMs: range(valuesByMetric(completed, (metrics) => metrics.tpotMs)),
    outputTokensPerSecond: range(
      valuesByMetric(completed, (metrics) => metrics.outputTokensPerSecond),
    ),
    totalMs: range(valuesByMetric(completed, (metrics) => metrics.totalMs)),
  };
}

function cacheRound(run: RunRecord, variant: 'cold' | 'warm'): CacheRoundReport | null {
  const step = run.steps.find(
    (candidate) => candidate.scenario === 'cache.prefix' && candidate.variant === variant,
  );
  if (!step) return null;
  const metrics = step.result?.metrics;
  return {
    stepId: step.id,
    completed: step.result?.status === 'completed' && Boolean(metrics),
    inputTokens: metrics?.inputTokens ?? null,
    cacheReadInputTokens: metrics?.cacheReadInputTokens ?? null,
    cacheWriteInputTokens: metrics?.cacheWriteInputTokens ?? null,
    cacheHitRate: metrics?.cacheHitRate ?? null,
    errorKind: step.result?.error?.kind ?? null,
  };
}

function buildCacheReport(run: RunRecord): CacheReport {
  const cold = cacheRound(run, 'cold');
  const warm = cacheRound(run, 'warm');
  if (!cold && !warm) {
    return {
      status: 'not_applicable',
      message: 'This run did not include the fixed-prefix cache scenario.',
      cold: null,
      warm: null,
    };
  }
  if (!cold?.completed || !warm?.completed) {
    return {
      status: 'not_completed',
      message: 'The cold or warm cache request did not complete, so cache hit cannot be determined.',
      cold,
      warm,
    };
  }
  if (warm.cacheReadInputTokens === null) {
    return {
      status: 'not_observable',
      message: 'The interface did not return a cache-read usage field for the warm request.',
      cold,
      warm,
    };
  }
  if (warm.cacheReadInputTokens > 0) {
    return {
      status: 'observed',
      message: 'The warm request reported cached input tokens read from the provider cache.',
      cold,
      warm,
    };
  }
  return {
    status: 'not_observed',
    message: 'The warm request completed but reported zero cached input tokens.',
    cold,
    warm,
  };
}

function modalityReport(run: RunRecord, capabilities: ProtocolCapabilities): ModalityReport[] {
  const reports: ModalityReport[] = [];
  for (const modality of ['image', 'audio', 'video'] as const) {
    const step = run.steps.find((candidate) => candidate.scenario === `modality.${modality}`);
    if (step?.result?.capability) {
      reports.push({
        modality,
        status: step.result.capability.status,
        reason: step.result.capability.reason ?? '',
      });
      continue;
    }
    if (!capabilities.modalities.includes(modality)) {
      reports.push({
        modality,
        status: 'not_applicable',
        reason: 'The selected protocol has no standard input format for this modality.',
      });
      continue;
    }
    reports.push({
      modality,
      status: 'not_tested',
      reason: step ? 'This step did not finish and no capability conclusion is available.' : 'This modality was not included.',
    });
  }
  return reports;
}

function modalityWord(report: ModalityReport): string {
  const name = report.modality === 'image' ? '图片' : report.modality === 'audio' ? '音频' : '视频';
  if (report.status === 'supported') return `${name}支持`;
  if (report.status === 'rejected') return `${name}被拒绝`;
  if (report.status === 'inconclusive') return `${name}无法确认`;
  if (report.status === 'not_tested') return `${name}未测`;
  return `${name}不适用`;
}

function buildSummary(run: RunRecord, performance: ScenarioReport[], modalities: ModalityReport[], cache: CacheReport): string {
  const basic = performance.find((scenario) => scenario.scenario === 'text.basic');
  const text = basic && basic.completedSamples > 0 ? '文字接口可用' : '文字接口未完成可用测试';
  const modalityText = modalities.map(modalityWord).join('；');
  const cacheText =
    cache.status === 'observed'
      ? '缓存观测到命中'
      : cache.status === 'not_observed'
        ? '缓存未观测到读取'
        : cache.status === 'not_observable'
          ? '缓存无法观测'
          : cache.status === 'not_completed'
            ? '缓存测试未完成'
            : '缓存测试不适用';
  return `${text}；${modalityText}；${cacheText}。`;
}

export function buildReport(run: RunRecord, capabilities: ProtocolCapabilities): TestReport {
  const performance = [
    scenarioReport(run, 'text.basic', '短问答'),
    scenarioReport(run, 'text.long-output', '持续输出'),
    scenarioReport(run, 'context.long', '长输入'),
  ];
  const cache = buildCacheReport(run);
  const modalities = modalityReport(run, capabilities);

  const notes = [
    '性能数字从测试执行端发出请求开始计时，包含连接和网络开销；它不是纯模型推理速度。',
    '缓存结论只依据接口返回的用量字段；未观测到不等于该服务不支持缓存。',
    '本报告只说明本次目标、协议、模型和测试规范下的结果，不判断模型厂商或上游。',
  ];
  if (run.steps.some((step) => step.result?.metrics && step.result.metrics.ttftMs === null)) {
    notes.push('至少一个步骤没有可用的流式首 token 时间，因此该步骤不参与 TTFT 和 TPOT 统计。');
  }
  if (
    run.steps.some(
      (step) => step.scenario === 'text.basic' && step.result?.metrics?.outputTokensPerSecond != null,
    )
  ) {
    notes.push(
      '短问答通常只有几十个输出 token，tokens/s 受输出长度和流式分块影响较大，仅作参考；更稳定的吞吐量请看完整测试的「持续输出」场景。',
    );
  }

  const finishedAt =
    [...run.steps]
      .map((step) => step.result?.finishedAt)
      .filter((value): value is string => Boolean(value))
      .sort()
      .at(-1) ?? run.updatedAt;

  return {
    schemaVersion: '1',
    summary: buildSummary(run, performance, modalities, cache),
    runId: run.id,
    suite: run.suite,
    suiteVersion: run.suiteVersion,
    target: run.target,
    createdAt: run.createdAt,
    finishedAt,
    performance,
    cache,
    modalities,
    notes,
    steps: run.steps,
  };
}
