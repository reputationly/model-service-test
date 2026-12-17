import { createClient, type Client } from '@edgeone/makers-pg';
import type { RunRecord } from '../core/types.js';

export interface StoredRun {
  run: RunRecord;
  version: number;
}

export interface QuotaLimits {
  maxActiveRuns: number;
  dailyRunLimit: number;
  activeMinutes: number;
  maxGlobalActive: number;
}

export interface CapabilityRecord {
  id: string;
  label: string;
  kind: 'judge';
  protocol: string;
  baseUrl: string;
  model: string;
  encryptedSecret: unknown;
  secretHint: string;
  timeoutMs: number;
  maxOutputTokens: number;
  enabled: boolean;
  updatedBy: string;
  updatedAt: string;
}

export type OnlineStoreErrorCode =
  | 'active_limit'
  | 'daily_limit'
  | 'global_limit'
  | 'conflict'
  | 'not_found'
  | 'database_error';

export class OnlineStoreError extends Error {
  constructor(
    readonly code: OnlineStoreErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface OnlineStore {
  createRun(ownerId: string, run: RunRecord, limits: QuotaLimits): Promise<void>;
  getRun(ownerId: string, id: string): Promise<StoredRun | null>;
  listRuns(ownerId: string): Promise<StoredRun[]>;
  saveRun(ownerId: string, run: RunRecord, expectedVersion: number): Promise<number>;
  deleteRun(ownerId: string, id: string): Promise<boolean>;
  listCapabilities(): Promise<CapabilityRecord[]>;
  getCapability(id: string): Promise<CapabilityRecord | null>;
  createCapability(record: CapabilityRecord): Promise<void>;
  saveCapability(record: CapabilityRecord): Promise<void>;
  deleteCapability(id: string): Promise<boolean>;
}

function isActive(run: RunRecord, now: Date, activeMinutes: number): boolean {
  if (!['pending', 'running'].includes(run.status)) return false;
  const updated = new Date(run.updatedAt).getTime();
  return Number.isFinite(updated) && now.getTime() - updated <= activeMinutes * 60_000;
}

export class MemoryOnlineStore implements OnlineStore {
  private readonly runs = new Map<string, { ownerId: string; run: RunRecord; version: number }>();
  private readonly capabilities = new Map<string, CapabilityRecord>();

  async createRun(ownerId: string, run: RunRecord, limits: QuotaLimits): Promise<void> {
    const now = new Date();
    const runs = [...this.runs.values()];
    const activeOwn = runs.filter(
      (item) => item.ownerId === ownerId && isActive(item.run, now, limits.activeMinutes),
    ).length;
    if (activeOwn >= limits.maxActiveRuns) {
      throw new OnlineStoreError('active_limit', '已有未完成的测试，请先继续或取消它。');
    }
    const dailyOwn = runs.filter((item) => {
      if (item.ownerId !== ownerId) return false;
      const created = new Date(item.run.createdAt).getTime();
      return now.getTime() - created <= 24 * 60 * 60 * 1000;
    }).length;
    if (dailyOwn >= limits.dailyRunLimit) {
      throw new OnlineStoreError('daily_limit', '今天的测试额度已用完。');
    }
    const globalActive = runs.filter((item) => isActive(item.run, now, limits.activeMinutes)).length;
    if (globalActive >= limits.maxGlobalActive) {
      throw new OnlineStoreError('global_limit', '当前测试人数较多，请稍后再试。');
    }
    this.runs.set(run.id, { ownerId, run: structuredClone(run), version: 1 });
  }

  async getRun(ownerId: string, id: string): Promise<StoredRun | null> {
    const found = this.runs.get(id);
    if (!found || found.ownerId !== ownerId) return null;
    return { run: structuredClone(found.run), version: found.version };
  }

  async listRuns(ownerId: string): Promise<StoredRun[]> {
    return [...this.runs.values()]
      .filter((item) => item.ownerId === ownerId)
      .sort((left, right) => right.run.createdAt.localeCompare(left.run.createdAt))
      .slice(0, 100)
      .map((item) => ({ run: structuredClone(item.run), version: item.version }));
  }

  async saveRun(ownerId: string, run: RunRecord, expectedVersion: number): Promise<number> {
    const found = this.runs.get(run.id);
    if (!found || found.ownerId !== ownerId) {
      throw new OnlineStoreError('not_found', '找不到这次测试。');
    }
    if (found.version !== expectedVersion) {
      throw new OnlineStoreError('conflict', '这个测试已经被另一个请求更新，请刷新后再试。');
    }
    found.run = structuredClone(run);
    found.version += 1;
    return found.version;
  }

  async deleteRun(ownerId: string, id: string): Promise<boolean> {
    const found = this.runs.get(id);
    if (!found || found.ownerId !== ownerId) return false;
    return this.runs.delete(id);
  }

  async listCapabilities(): Promise<CapabilityRecord[]> {
    return [...this.capabilities.values()]
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map((record) => structuredClone(record));
  }

  async getCapability(id: string): Promise<CapabilityRecord | null> {
    const found = this.capabilities.get(id);
    return found ? structuredClone(found) : null;
  }

  async createCapability(record: CapabilityRecord): Promise<void> {
    this.capabilities.set(record.id, structuredClone(record));
  }

  async saveCapability(record: CapabilityRecord): Promise<void> {
    if (!this.capabilities.has(record.id)) {
      throw new OnlineStoreError('not_found', '找不到这个评审模型配置。');
    }
    this.capabilities.set(record.id, structuredClone(record));
  }

  async deleteCapability(id: string): Promise<boolean> {
    return this.capabilities.delete(id);
  }
}

interface RunRow {
  state: RunRecord;
  version: number;
}

function quotaError(error: { code?: string; message?: string }): OnlineStoreError {
  const message = error.message ?? '';
  if (message.includes('MST_ACTIVE_LIMIT')) {
    return new OnlineStoreError('active_limit', '已有未完成的测试，请先继续或取消它。');
  }
  if (message.includes('MST_DAILY_LIMIT')) {
    return new OnlineStoreError('daily_limit', '今天的测试额度已用完。');
  }
  if (message.includes('MST_GLOBAL_LIMIT')) {
    return new OnlineStoreError('global_limit', '当前测试人数较多，请稍后再试。');
  }
  return new OnlineStoreError('database_error', '在线存储暂时不可用。');
}

/**
 * EdgeOne Makers PostgreSQL store. Quota checks and run creation live in the
 * `mst_create_run` SQL function (see sql/001_init.sql), so concurrent requests
 * cannot both consume the last quota slot.
 */
export class PostgresOnlineStore implements OnlineStore {
  private readonly db: Client;

  constructor(url: string, secretKey: string) {
    this.db = createClient(url, secretKey);
  }

  async createRun(ownerId: string, run: RunRecord, limits: QuotaLimits): Promise<void> {
    const { error } = await this.db.rpc('mst_create_run', {
      p_id: run.id,
      p_owner: ownerId,
      p_state: run,
      p_max_active: limits.maxActiveRuns,
      p_daily_limit: limits.dailyRunLimit,
      p_active_minutes: limits.activeMinutes,
      p_max_global: limits.maxGlobalActive,
    });
    if (error) throw quotaError(error);
  }

  async getRun(ownerId: string, id: string): Promise<StoredRun | null> {
    const { data, error } = await this.db
      .from('mst_runs')
      .select('state, version')
      .eq('id', id)
      .eq('owner_id', ownerId)
      .maybeSingle();
    if (error) throw new OnlineStoreError('database_error', '在线存储暂时不可用。');
    if (!data) return null;
    const row = data as RunRow;
    return { run: row.state, version: row.version };
  }

  async listRuns(ownerId: string): Promise<StoredRun[]> {
    const { data, error } = await this.db
      .from('mst_runs')
      .select('state, version')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw new OnlineStoreError('database_error', '在线存储暂时不可用。');
    return (data as RunRow[] | null)?.map((row) => ({ run: row.state, version: row.version })) ?? [];
  }

  async saveRun(ownerId: string, run: RunRecord, expectedVersion: number): Promise<number> {
    const { data, error } = await this.db
      .from('mst_runs')
      .update({
        state: run,
        version: expectedVersion + 1,
        updated_at: new Date().toISOString(),
      })
      .eq('id', run.id)
      .eq('owner_id', ownerId)
      .eq('version', expectedVersion)
      .select('version')
      .maybeSingle();
    if (error) throw new OnlineStoreError('database_error', '在线存储暂时不可用。');
    if (!data) {
      throw new OnlineStoreError('conflict', '这个测试已经被另一个请求更新，请刷新后再试。');
    }
    return (data as { version: number }).version;
  }

  async deleteRun(ownerId: string, id: string): Promise<boolean> {
    const { data, error } = await this.db
      .from('mst_runs')
      .delete()
      .eq('id', id)
      .eq('owner_id', ownerId)
      .select('id');
    if (error) throw new OnlineStoreError('database_error', '在线存储暂时不可用。');
    return Array.isArray(data) && data.length > 0;
  }

  async listCapabilities(): Promise<CapabilityRecord[]> {
    const { data, error } = await this.db
      .from('mst_capabilities')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(100);
    if (error) throw new OnlineStoreError('database_error', '在线存储暂时不可用。');
    return Array.isArray(data) ? data.map(capabilityFromRow) : [];
  }

  async getCapability(id: string): Promise<CapabilityRecord | null> {
    const { data, error } = await this.db
      .from('mst_capabilities')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new OnlineStoreError('database_error', '在线存储暂时不可用。');
    return data ? capabilityFromRow(data as Record<string, unknown>) : null;
  }

  async createCapability(record: CapabilityRecord): Promise<void> {
    const { error } = await this.db.from('mst_capabilities').insert(capabilityToRow(record));
    if (error) throw new OnlineStoreError('database_error', '无法保存评审模型配置。');
  }

  async saveCapability(record: CapabilityRecord): Promise<void> {
    const { data, error } = await this.db
      .from('mst_capabilities')
      .update(capabilityToRow(record))
      .eq('id', record.id)
      .select('id')
      .maybeSingle();
    if (error) throw new OnlineStoreError('database_error', '无法保存评审模型配置。');
    if (!data) throw new OnlineStoreError('not_found', '找不到这个评审模型配置。');
  }

  async deleteCapability(id: string): Promise<boolean> {
    const { data, error } = await this.db
      .from('mst_capabilities')
      .delete()
      .eq('id', id)
      .select('id');
    if (error) throw new OnlineStoreError('database_error', '无法删除评审模型配置。');
    return Array.isArray(data) && data.length > 0;
  }
}

function capabilityFromRow(row: Record<string, unknown>): CapabilityRecord {
  return {
    id: String(row.id),
    label: String(row.label),
    kind: 'judge',
    protocol: String(row.protocol),
    baseUrl: String(row.base_url),
    model: String(row.model),
    encryptedSecret: row.secret_encrypted,
    secretHint: String(row.secret_hint ?? ''),
    timeoutMs: Number(row.timeout_ms),
    maxOutputTokens: Number(row.max_output_tokens),
    enabled: Boolean(row.enabled),
    updatedBy: String(row.updated_by ?? ''),
    updatedAt: String(row.updated_at),
  };
}

function capabilityToRow(record: CapabilityRecord): Record<string, unknown> {
  return {
    id: record.id,
    label: record.label,
    kind: record.kind,
    protocol: record.protocol,
    base_url: record.baseUrl,
    model: record.model,
    secret_encrypted: record.encryptedSecret,
    secret_hint: record.secretHint,
    timeout_ms: record.timeoutMs,
    max_output_tokens: record.maxOutputTokens,
    enabled: record.enabled,
    updated_by: record.updatedBy,
    updated_at: record.updatedAt,
  };
}
