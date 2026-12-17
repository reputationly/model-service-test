import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { RunRecord } from '../core/types.js';

const SAFE_RUN_ID = /^[A-Za-z0-9_-]+$/;

export class LocalRunStore {
  private readonly runsDirectory: string;

  constructor(dataDirectory: string) {
    this.runsDirectory = path.join(dataDirectory, 'runs');
  }

  async init(): Promise<void> {
    await mkdir(this.runsDirectory, { recursive: true });
  }

  private fileFor(id: string): string {
    if (!SAFE_RUN_ID.test(id)) {
      throw new Error('Invalid run id');
    }
    return path.join(this.runsDirectory, `${id}.json`);
  }

  async save(run: RunRecord): Promise<void> {
    const file = this.fileFor(run.id);
    const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temporary, JSON.stringify(run, null, 2), { encoding: 'utf8', mode: 0o600 });
    await rename(temporary, file);
  }

  async get(id: string): Promise<RunRecord | null> {
    try {
      const raw = await readFile(this.fileFor(id), 'utf8');
      return JSON.parse(raw) as RunRecord;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  async list(): Promise<RunRecord[]> {
    const names = await readdir(this.runsDirectory);
    const runs: RunRecord[] = [];
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      try {
        runs.push(JSON.parse(await readFile(path.join(this.runsDirectory, name), 'utf8')) as RunRecord);
      } catch {
        // A partially written or hand-edited report must not make the history unusable.
      }
    }
    return runs.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async delete(id: string): Promise<boolean> {
    try {
      await unlink(this.fileFor(id));
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return false;
      }
      throw error;
    }
  }
}
