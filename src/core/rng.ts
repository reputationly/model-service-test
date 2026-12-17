import { createHash } from 'node:crypto';

export class DeterministicRng {
  private counter = 0;
  private bytes = Buffer.alloc(0);
  private offset = 0;
  private readonly seed: string;

  constructor(seed: string) {
    this.seed = seed;
  }

  private refill(): void {
    const hash = createHash('sha256');
    hash.update(this.seed);
    hash.update(':');
    hash.update(String(this.counter));
    this.counter += 1;
    this.bytes = hash.digest();
    this.offset = 0;
  }

  private nextByte(): number {
    if (this.offset >= this.bytes.length) {
      this.refill();
    }
    return this.bytes[this.offset++];
  }

  nextUint32(): number {
    return (
      ((this.nextByte() << 24) >>> 0) +
      (this.nextByte() << 16) +
      (this.nextByte() << 8) +
      this.nextByte()
    );
  }

  int(minInclusive: number, maxExclusive: number): number {
    if (maxExclusive <= minInclusive) {
      throw new Error('Invalid random range');
    }
    return minInclusive + (this.nextUint32() % (maxExclusive - minInclusive));
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('Cannot pick from an empty list');
    }
    return items[this.int(0, items.length)];
  }

  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swapIndex = this.int(0, index + 1);
      [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
    }
    return copy;
  }

  code(length: number, alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'): string {
    let result = '';
    for (let index = 0; index < length; index += 1) {
      result += alphabet[this.int(0, alphabet.length)];
    }
    return result;
  }
}
