import type {
  MaterializedStep,
  Modality,
  ModelInput,
  ProtocolCapabilities,
  ProtocolId,
  RunRecord,
  ScenarioId,
  StepDefinition,
  SuiteId,
} from './types.js';
import { encodePng, type RgbColor } from './png.js';
import { DeterministicRng } from './rng.js';
import { VIDEO_ASSETS } from './video-assets.js';
import { encodeBeepWav } from './wav.js';

export const SUITE_VERSION = '2026-12-18.1';

const CACHE_WAIT_MS = 1500;
const BASIC_SAMPLE_COUNT = 3;
const CACHE_PREFIX_TARGET_CHARS = 18000;
const LONG_CONTEXT_TARGET_CHARS = 9000;
// Reasoning models spend hidden output tokens before the answer; keep enough
// budget for both the visible short answer and the reasoning that precedes it.
const ANSWER_TOKEN_BUDGET = 1024;

function addStep(
  steps: StepDefinition[],
  scenario: ScenarioId,
  variant: string,
  label: string,
  waitBeforeMs?: number,
): void {
  steps.push({
    id: `${scenario}:${variant}`,
    ordinal: steps.length + 1,
    scenario,
    variant,
    label,
    ...(waitBeforeMs !== undefined ? { waitBeforeMs } : {}),
  });
}

export function buildSuitePlan(
  protocol: ProtocolId,
  suite: SuiteId,
  capabilities: ProtocolCapabilities,
): StepDefinition[] {
  const steps: StepDefinition[] = [];

  addStep(steps, 'text.basic', 'warmup', '文字问答 · 预热（不计入统计）');
  for (let sample = 1; sample <= BASIC_SAMPLE_COUNT; sample += 1) {
    addStep(steps, 'text.basic', `sample-${sample}`, `文字问答 · 第 ${sample} 次采样`);
  }

  addStep(steps, 'cache.prefix', 'cold', '固定前缀重放 · 冷请求');
  addStep(steps, 'cache.prefix', 'warm', '固定前缀重放 · 热请求', CACHE_WAIT_MS);

  if (suite === 'full') {
    addStep(steps, 'text.long-output', 'sample-1', '持续输出');
    addStep(steps, 'context.long', 'sample-1', '长输入回忆');
  }

  for (const modality of capabilities.modalities) {
    addStep(steps, `modality.${modality}` as ScenarioId, 'sample-1', `${modalityLabel(modality)}输入`);
  }

  // Protocol is part of the plan generation input so the caller cannot silently
  // change it after the run is created. The plan itself does not need to store it.
  void protocol;
  return steps;
}

export function modalityLabel(modality: Modality): string {
  if (modality === 'image') return '图片';
  if (modality === 'audio') return '音频';
  return '视频';
}

function cleanAnswer(answer: string): string {
  return answer
    .trim()
    .replace(/^```[a-zA-Z0-9_-]*\s*/, '')
    .replace(/\s*```$/, '')
    .replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, '')
    .replace(/[。.!！]+$/g, '')
    .trim();
}

function normalizedLower(answer: string): string {
  return cleanAnswer(answer).toLowerCase();
}

function containsCode(answer: string, expected: string): boolean {
  return normalizedLower(answer).includes(expected.toLowerCase());
}

function checkCoordinate(answer: string, row: number, col: number): boolean {
  const candidate = cleanAnswer(answer);
  const match = /^\D*([12])\D+([12])\D*$/.exec(candidate);
  return match !== null && Number(match[1]) === row && Number(match[2]) === col;
}

function checkSingleNumber(answer: string, expected: number): boolean {
  const candidate = cleanAnswer(answer);
  const match = /^\D*(\d+)\D*$/.exec(candidate);
  return match !== null && Number(match[1]) === expected;
}

function checkLongOutput(answer: string): boolean {
  const numbers = cleanAnswer(answer)
    .match(/\d+/g)
    ?.map((value) => Number(value));
  if (!numbers || numbers.length !== 80) return false;
  return numbers.every((value, index) => value === index + 1);
}

function makeManual(
  rng: DeterministicRng,
  targetChars: number,
  facts: Array<{ label: string; value: string }>,
): string {
  const chunks: string[] = [
    `MODEL SERVICE TEST MAINTENANCE MANUAL`,
    `Document nonce: ${rng.code(10)}`,
    '',
  ];
  let index = 1;
  while (chunks.join('\n').length < targetChars) {
    const section = index.toString().padStart(4, '0');
    const code = rng.code(5);
    chunks.push(
      `Record ${section}: Routine inspection entry for equipment ${rng.code(4)}. ` +
        `The service interval is ${rng.int(2, 48)} hours and the reference code is ${code}. ` +
        'If the indicator is steady, continue the routine inspection and record the result. ' +
        'If the indicator flickers, repeat the observation before drawing a conclusion.',
    );
    if (index === Math.floor(targetChars / 240)) {
      for (const fact of facts) {
        chunks.push(`IMPORTANT FACT for ${fact.label}: ${fact.value}`);
      }
    }
    index += 1;
  }
  for (const fact of facts) {
    const sentence = `IMPORTANT FACT for ${fact.label}: ${fact.value}`;
    if (!chunks.includes(sentence)) {
      chunks.push(sentence);
    }
  }
  return chunks.join('\n');
}

function sharedSystem(): string {
  return '你正在接受接口测试。严格遵循格式要求，只输出最终要求的内容，不解释，不展示推理过程。';
}

function textFor(parts: ModelInput['parts'], fallback = ''): string {
  return parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text ?? '')
    .join('\n') || fallback;
}

export function materializeStep(run: RunRecord, step: StepDefinition): MaterializedStep {
  const seed = `${run.seed}:${step.scenario}${step.scenario === 'cache.prefix' ? '' : `:${step.id}`}`;
  const rng = new DeterministicRng(seed);

  if (step.scenario === 'text.basic') {
    const expected = rng.code(6);
    return {
      input: {
        system: sharedSystem(),
        parts: [
          {
            type: 'text',
            text: `请原样输出这个验证码：${expected}。只输出验证码，不要解释。`,
          },
        ],
        maxOutputTokens: ANSWER_TOKEN_BUDGET,
      },
      expected,
      checkMethod: 'code_contained',
      check: (answer) => containsCode(answer, expected),
    };
  }

  if (step.scenario === 'text.long-output') {
    return {
      input: {
        system: sharedSystem(),
        parts: [
          {
            type: 'text',
            text: '请从 1 开始，按每行一个数字连续写到 80，只输出数字，不要写其他文字。',
          },
        ],
        maxOutputTokens: ANSWER_TOKEN_BUDGET,
      },
      checkMethod: 'numbers_1_to_80',
      check: checkLongOutput,
    };
  }

  if (step.scenario === 'context.long') {
    const label = `BLADE-${rng.code(4)}`;
    const expected = rng.code(6);
    const manual = makeManual(new DeterministicRng(`${run.seed}:context.manual`), LONG_CONTEXT_TARGET_CHARS, [
      { label, value: expected },
    ]);
    return {
      input: {
        system: sharedSystem(),
        parts: [
          {
            type: 'text',
            text: `${manual}\n\n请只回答设备 ${label} 的校验码。`,
          },
        ],
        maxOutputTokens: ANSWER_TOKEN_BUDGET,
      },
      expected,
      checkMethod: 'code_contained_from_material',
      check: (answer) => containsCode(answer, expected),
    };
  }

  if (step.scenario === 'cache.prefix') {
    const materialRng = new DeterministicRng(`${run.seed}:cache.manual`);
    const labelA = `A-${materialRng.code(4)}`;
    const labelB = `B-${materialRng.code(4)}`;
    const valueA = materialRng.code(6);
    const valueB = materialRng.code(6);
    const manual = makeManual(materialRng, CACHE_PREFIX_TARGET_CHARS, [
      { label: labelA, value: valueA },
      { label: labelB, value: valueB },
    ]);
    const isWarm = step.variant === 'warm';
    const label = isWarm ? labelB : labelA;
    const expected = isWarm ? valueB : valueA;
    return {
      input: {
        system: sharedSystem(),
        cacheablePrefix: manual,
        parts: [{ type: 'text', text: `请只回答 ${label} 的校验码。` }],
        maxOutputTokens: ANSWER_TOKEN_BUDGET,
      },
      expected,
      checkMethod: 'code_contained_in_shared_prefix',
      check: (answer) => containsCode(answer, expected),
    };
  }

  if (step.scenario === 'modality.image') {
    const greenIndex = rng.int(0, 4);
    const palette: RgbColor[] = [
      [237, 28, 36],
      [0, 112, 192],
      [255, 192, 0],
      [112, 48, 160],
    ];
    const colors = rng.shuffle(palette).slice(0, 3);
    const cells: RgbColor[] = [];
    let paletteIndex = 0;
    for (let index = 0; index < 4; index += 1) {
      cells.push(index === greenIndex ? [52, 199, 89] : colors[paletteIndex++]);
    }
    const width = 240;
    const height = 240;
    const divider = 8;
    const half = width / 2;
    const png = encodePng(width, height, (x, y) => {
      const dividerX = Math.abs(x - half) <= divider;
      const dividerY = Math.abs(y - half) <= divider;
      if (dividerX || dividerY) {
        return [255, 255, 255];
      }
      const cell = (y >= half ? 2 : 0) + (x >= half ? 1 : 0);
      return cells[cell];
    });
    const row = Math.floor(greenIndex / 2) + 1;
    const col = (greenIndex % 2) + 1;
    const expected = `${row},${col}`;
    return {
      input: {
        system: sharedSystem(),
        parts: [
          { type: 'image', mimeType: 'image/png', dataBase64: png.toString('base64') },
          {
            type: 'text',
            text: '这是一张 2×2 的彩色方格图。绿色格子从上往下、从左往右数，在第几行第几列？只回答两个数字，例如 1,2。',
          },
        ],
        maxOutputTokens: ANSWER_TOKEN_BUDGET,
      },
      expected,
      checkMethod: 'grid_coordinate',
      check: (answer) => checkCoordinate(answer, row, col),
      capability: 'image',
    };
  }

  if (step.scenario === 'modality.audio') {
    const beepCount = rng.int(2, 6);
    const wav = encodeBeepWav(beepCount);
    return {
      input: {
        system: sharedSystem(),
        parts: [
          { type: 'audio', mimeType: 'audio/wav', dataBase64: wav.toString('base64') },
          {
            type: 'text',
            text: '请听这段音频，数一数里面有多少次短提示音，只回答数字。',
          },
        ],
        maxOutputTokens: ANSWER_TOKEN_BUDGET,
      },
      expected: String(beepCount),
      checkMethod: 'single_number',
      check: (answer) => checkSingleNumber(answer, beepCount),
      capability: 'audio',
    };
  }

  if (step.scenario === 'modality.video') {
    const asset = rng.pick(VIDEO_ASSETS);
    return {
      input: {
        system: sharedSystem(),
        parts: [
          { type: 'video', mimeType: asset.mimeType, dataBase64: asset.dataBase64 },
          {
            type: 'text',
            text: '请观看这段视频。视频中依次出现了三张单色画面，请回答第二张画面的颜色，只回答颜色名称。',
          },
        ],
        maxOutputTokens: ANSWER_TOKEN_BUDGET,
      },
      expected: asset.secondColor,
      checkMethod: 'color_alias',
      check: (answer) => asset.aliases.some((alias) => normalizedLower(answer).includes(alias.toLowerCase())),
      capability: 'video',
    };
  }

  throw new Error(`No materializer for scenario ${step.scenario}`);
}

export function textInputFor(step: MaterializedStep): string {
  return textFor(step.input.parts);
}
