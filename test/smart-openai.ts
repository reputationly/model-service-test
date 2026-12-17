import { inflateSync } from 'node:zlib';
import type { CapturedRequest } from './helpers.js';
import { sseChunks, sseData } from './helpers.js';

interface MockResult {
  headers: Record<string, string>;
  chunks: string[];
  delayMs?: number;
}

interface ChatMessage {
  role?: string;
  content?: string | Array<Record<string, unknown>>;
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) => (part && typeof part === 'object' && typeof (part as Record<string, unknown>).text === 'string'
      ? String((part as Record<string, unknown>).text)
      : ''))
    .join('\n');
}

function dataFromUserContent(content: unknown, type: string): string | null {
  if (!Array.isArray(content)) return null;
  for (const part of content) {
    if (!part || typeof part !== 'object') continue;
    const item = part as Record<string, unknown>;
    if (type === 'image' && item.type === 'image_url') {
      const image = item.image_url as Record<string, unknown> | undefined;
      const url = String(image?.url ?? '');
      const match = /^data:image\/png;base64,(.+)$/.exec(url);
      if (match) return match[1];
    }
    if (type === 'audio' && item.type === 'input_audio') {
      const audio = item.input_audio as Record<string, unknown> | undefined;
      if (typeof audio?.data === 'string') return audio.data;
    }
  }
  return null;
}

function decodePngGreenPosition(base64: string): string {
  const buffer = Buffer.from(base64, 'base64');
  let offset = 8;
  let width = 0;
  let height = 0;
  const idat: Buffer[] = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
    }
    if (type === 'IDAT') idat.push(data);
    offset += 12 + length;
  }
  const inflated = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  for (let y = 0; y < height; y += 1) {
    if (inflated[y * (stride + 1)] !== 0) {
      throw new Error('Unsupported PNG filter in test fixture');
    }
  }
  for (let y = 1; y < height; y += 3) {
    for (let x = 1; x < width; x += 3) {
      const pixelOffset = y * (stride + 1) + 1 + x * 4;
      const red = inflated[pixelOffset];
      const green = inflated[pixelOffset + 1];
      const blue = inflated[pixelOffset + 2];
      if (green > red + 40 && green > blue + 30) {
        return `${y < height / 2 ? 1 : 2},${x < width / 2 ? 1 : 2}`;
      }
    }
  }
  throw new Error('No green cell found in PNG fixture');
}

function countWavBeeps(base64: string): number {
  const buffer = Buffer.from(base64, 'base64');
  let offset = 12;
  let dataStart = -1;
  let dataLength = 0;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    if (id === 'data') {
      dataStart = offset + 8;
      dataLength = size;
      break;
    }
    offset += 8 + size;
  }
  if (dataStart < 0) throw new Error('WAV data chunk missing');
  let active = false;
  let beeps = 0;
  let quietWindows = 0;
  const windowSize = 160; // 10 ms at the 16 kHz fixture sample rate.
  for (let pos = dataStart; pos + windowSize * 2 <= dataStart + dataLength; pos += windowSize * 2) {
    let squareSum = 0;
    for (let index = 0; index < windowSize; index += 1) {
      const sample = buffer.readInt16LE(pos + index * 2) / 32768;
      squareSum += sample * sample;
    }
    const rms = Math.sqrt(squareSum / windowSize);
    if (rms > 0.05) {
      if (!active) {
        active = true;
        beeps += 1;
      }
      quietWindows = 0;
    } else {
      quietWindows += 1;
      if (active && quietWindows >= 2) {
        active = false;
      }
    }
  }
  return beeps;
}

function answerFor(request: CapturedRequest): { answer: string; cachedTokens: number } {
  const body = request.json as Record<string, unknown>;
  const messages = Array.isArray(body.messages) ? (body.messages as ChatMessage[]) : [];
  const system = messages.filter((message) => message.role === 'system').map((message) => textOf(message.content)).join('\n');
  const user = messages.filter((message) => message.role === 'user').at(-1);
  if (!user) return { answer: '', cachedTokens: 0 };
  const text = textOf(user.content);

  const basic = /请原样输出这个验证码：([A-Z0-9]{6})/.exec(text);
  if (basic) return { answer: basic[1], cachedTokens: 0 };

  if (text.includes('从 1 开始') && text.includes('写到 80')) {
    return { answer: Array.from({ length: 80 }, (_, index) => String(index + 1)).join('\n'), cachedTokens: 0 };
  }

  const device = /请只回答设备 (BLADE-[A-Z0-9]+) 的校验码/.exec(text);
  if (device) {
    const fact = new RegExp(`IMPORTANT FACT for ${device[1]}: ([A-Z0-9]+)`).exec(system);
    return { answer: fact?.[1] ?? '', cachedTokens: 0 };
  }

  const cacheQuestion = /请只回答 ([AB]-[A-Z0-9]+) 的校验码/.exec(text);
  if (cacheQuestion) {
    const fact = new RegExp(`IMPORTANT FACT for ${cacheQuestion[1]}: ([A-Z0-9]+)`).exec(system);
    const isWarm = cacheQuestion[1].startsWith('B-');
    return { answer: fact?.[1] ?? '', cachedTokens: isWarm ? 75 : 0 };
  }

  if (text.includes('绿色格子')) {
    const data = dataFromUserContent(user.content, 'image');
    if (!data) return { answer: '', cachedTokens: 0 };
    return { answer: decodePngGreenPosition(data), cachedTokens: 0 };
  }

  if (text.includes('短提示音')) {
    const data = dataFromUserContent(user.content, 'audio');
    if (!data) return { answer: '', cachedTokens: 0 };
    return { answer: String(countWavBeeps(data)), cachedTokens: 0 };
  }

  return { answer: 'I could not determine a test answer.', cachedTokens: 0 };
}

export function smartOpenAIChatResponse(request: CapturedRequest): MockResult {
  const { answer, cachedTokens } = answerFor(request);
  const split = Math.max(1, Math.floor(answer.length / 2));
  const completionTokens = Math.max(2, Math.min(100, answer.split(/\s+/).filter(Boolean).length));
  const chunks = [
    sseData({
      model: 'mock-model',
      choices: [{ delta: { content: answer.slice(0, split) } }],
    }),
    sseData({
      model: 'mock-model',
      choices: [{ delta: { content: answer.slice(split) }, finish_reason: 'stop' }],
    }),
    sseData({
      choices: [],
      usage: {
        prompt_tokens: 100,
        completion_tokens: completionTokens,
        prompt_tokens_details: { cached_tokens: cachedTokens },
      },
    }),
    sseData('[DONE]'),
  ];
  return {
    headers: { 'content-type': 'text/event-stream' },
    chunks: sseChunks(chunks),
    delayMs: 2,
  };
}
