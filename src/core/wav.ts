function writeString(buffer: Buffer, offset: number, value: string): void {
  buffer.write(value, offset, 'ascii');
}

export function encodeBeepWav(beepCount: number): Buffer {
  const sampleRate = 16000;
  const beepSeconds = 0.16;
  const gapSeconds = 0.16;
  const leadingSilence = 0.12;
  const beepSamples = Math.floor(sampleRate * beepSeconds);
  const gapSamples = Math.floor(sampleRate * gapSeconds);
  const leadSamples = Math.floor(sampleRate * leadingSilence);
  const totalSamples = leadSamples + beepCount * beepSamples + (beepCount - 1) * gapSamples;
  const data = Buffer.alloc(totalSamples * 2);

  let cursor = leadSamples;
  for (let beep = 0; beep < beepCount; beep += 1) {
    for (let index = 0; index < beepSamples; index += 1) {
      const sampleIndex = cursor + index;
      const envelope = Math.min(1, index / 120, (beepSamples - index) / 120);
      const value = Math.sin((2 * Math.PI * 880 * index) / sampleRate) * 0.4 * Math.max(0, envelope);
      data.writeInt16LE(Math.round(value * 32767), sampleIndex * 2);
    }
    cursor += beepSamples + gapSamples;
  }

  const header = Buffer.alloc(44);
  writeString(header, 0, 'RIFF');
  header.writeUInt32LE(36 + data.length, 4);
  writeString(header, 8, 'WAVE');
  writeString(header, 12, 'fmt ');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  writeString(header, 36, 'data');
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}
