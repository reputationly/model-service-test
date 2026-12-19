import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdir } from 'node:fs/promises';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { isMainThread } from 'node:worker_threads';
import { buildReport } from '../core/report.js';
import { executeStep, shouldAbortAfterStep } from '../core/runner.js';
import {
  attachStepResult,
  cancelRun,
  createRunRecord,
  markRemainingSkipped,
  toPublicRun,
} from '../core/runs.js';
import { SUITE_VERSION } from '../core/suites.js';
import { PROTOCOL_IDS, type CreateRunBody, type ProtocolId, type RunRecord, type RuntimePolicy, type SuiteId } from '../core/types.js';
import { PROTOCOL_CAPABILITIES, getAdapter } from '../protocols/index.js';
import { LocalRunStore } from './store.js';

const APP_NAME = '模型测试';
const APP_VERSION = '0.2.12';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function baseHeaders(): Record<string, string> {
  return {
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'x-frame-options': 'DENY',
    'content-security-policy':
      "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'",
    'cache-control': 'no-store',
  };
}

function sendJson(response: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    ...baseHeaders(),
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
  });
  response.end(body);
}

async function readJsonBody(request: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 64 * 1024) {
      throw new HttpError(413, 'body_too_large', '请求体超过限制。');
    }
    chunks.push(buffer);
  }
  if (size === 0) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'invalid_json', '请求体不是有效的 JSON。');
  }
}

function buildOfflineConfig(policy: RuntimePolicy) {
  return {
    appName: APP_NAME,
    version: APP_VERSION,
    mode: 'offline',
    suiteVersion: SUITE_VERSION,
    protocols: PROTOCOL_CAPABILITIES,
    features: {
      history: true,
      quota: false,
      judge: false,
      login: false,
    },
    policy: {
      allowPrivateNetwork: policy.allowPrivateNetwork,
      allowInsecureHttp: policy.allowInsecureHttp,
      timeoutMs: policy.timeoutMs,
    },
  };
}

function isSuite(value: unknown): value is SuiteId {
  return value === 'quick' || value === 'full';
}

function validateCreateBody(body: Record<string, unknown>): CreateRunBody {
  const protocol = body.protocol;
  const baseUrl = body.baseUrl;
  const model = body.model;
  const suite = body.suite;
  if (typeof protocol !== 'string' || !PROTOCOL_IDS.includes(protocol as (typeof PROTOCOL_IDS)[number])) {
    throw new HttpError(400, 'unsupported_protocol', '请选择受支持的接口协议。');
  }
  if (typeof baseUrl !== 'string' || !baseUrl.trim()) {
    throw new HttpError(400, 'missing_base_url', '请填写 API 地址。');
  }
  if (typeof model !== 'string' || !model.trim()) {
    throw new HttpError(400, 'missing_model', '请填写目标模型。');
  }
  if (!isSuite(suite)) {
    throw new HttpError(400, 'invalid_suite', '请选择快速体检或完整测试。');
  }
  return { protocol: protocol as ProtocolId, baseUrl, model, suite };
}

function summarizeRun(run: RunRecord) {
  const capabilities = getAdapter(run.target.protocol).capabilities;
  const report = buildReport(run, capabilities);
  return {
    id: run.id,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
    model: run.target.model,
    protocol: run.target.protocol,
    suite: run.suite,
    status: run.status,
    summary: report.summary,
    completedSteps: run.steps.filter((step) => step.result).length,
    totalSteps: run.steps.length,
  };
}

function createLockMap() {
  const locks = new Map<string, Promise<void>>();
  return async function withLock<T>(id: string, task: () => Promise<T>): Promise<T> {
    const previous = locks.get(id) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => gate);
    locks.set(id, tail);
    await previous;
    try {
      return await task();
    } finally {
      release();
      if (locks.get(id) === tail) {
        locks.delete(id);
      }
    }
  };
}

export interface OfflineServerOptions {
  dataDirectory: string;
  webDirectory: string;
  policy: RuntimePolicy;
  host?: string;
  port?: number;
  /** Called after a local browser request has acknowledged the quit action. */
  onQuit?: () => void;
}

export interface OfflineServer {
  server: http.Server;
  url: string;
  store: LocalRunStore;
  close: () => Promise<void>;
}

export async function createOfflineServer(options: OfflineServerOptions): Promise<OfflineServer> {
  const store = new LocalRunStore(options.dataDirectory);
  await store.init();
  await mkdir(options.webDirectory, { recursive: true });
  const withLock = createLockMap();

  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const pathname = url.pathname;
      const method = request.method ?? 'GET';

      if (pathname === '/api/config' && method === 'GET') {
        sendJson(response, 200, buildOfflineConfig(options.policy));
        return;
      }

      if (pathname === '/api/app/quit' && method === 'POST') {
        const origin = request.headers.origin;
        if (origin && origin !== `http://${request.headers.host ?? ''}`) {
          throw new HttpError(403, 'forbidden', '不能从外部页面退出离线版。');
        }
        response.once('finish', () => setImmediate(() => options.onQuit?.()));
        sendJson(response, 200, { ok: true });
        return;
      }

      if (pathname === '/api/runs' && method === 'GET') {
        const runs = await store.list();
        sendJson(response, 200, { runs: runs.map(summarizeRun) });
        return;
      }

      if (pathname === '/api/runs' && method === 'POST') {
        const body = await readJsonBody(request);
        const input = validateCreateBody(body);
        const capabilities = getAdapter(input.protocol).capabilities;
        const run = createRunRecord(input, capabilities, options.policy);
        await store.save(run);
        sendJson(response, 201, {
          run: toPublicRun(run),
          report: buildReport(run, capabilities),
        });
        return;
      }

      const stepMatch = /^\/api\/runs\/([^/]+)\/steps\/(.+)$/.exec(pathname);
      if (stepMatch && method === 'POST') {
        const runId = decodeURIComponent(stepMatch[1]);
        const stepId = decodeURIComponent(stepMatch[2]);
        const result = await withLock(runId, async () => {
          const run = await store.get(runId);
          if (!run) throw new HttpError(404, 'run_not_found', '找不到这次测试。');
          const step = run.steps.find((candidate) => candidate.id === stepId);
          if (!step) throw new HttpError(404, 'step_not_found', '找不到这个测试步骤。');
          if (step.result) {
            return { run, report: buildReport(run, getAdapter(run.target.protocol).capabilities) };
          }
          if (run.status === 'cancelled' || run.status === 'completed' || run.status === 'partial') {
            throw new HttpError(409, 'run_closed', '这次测试已经结束，不能再执行步骤。');
          }
          if (run.steps.some((candidate) => candidate.ordinal < step.ordinal && !candidate.result)) {
            throw new HttpError(409, 'step_out_of_order', '请按顺序执行测试步骤。');
          }
          const body = await readJsonBody(request);
          const apiKey = body.apiKey;
          if (typeof apiKey !== 'string' || !apiKey.trim()) {
            throw new HttpError(400, 'missing_api_key', '请填写 API Key。');
          }
          const stepResult = await executeStep(run, step, apiKey.trim(), options.policy);
          attachStepResult(run, step.id, stepResult);
          if (shouldAbortAfterStep(step, stepResult)) {
            markRemainingSkipped(run, step.ordinal + 1);
          }
          await store.save(run);
          return { run, report: buildReport(run, getAdapter(run.target.protocol).capabilities) };
        });
        sendJson(response, 200, {
          run: toPublicRun(result.run),
          report: result.report,
        });
        return;
      }

      const cancelMatch = /^\/api\/runs\/([^/]+)\/cancel$/.exec(pathname);
      if (cancelMatch && method === 'POST') {
        const runId = decodeURIComponent(cancelMatch[1]);
        const run = await withLock(runId, async () => {
          const loaded = await store.get(runId);
          if (!loaded) throw new HttpError(404, 'run_not_found', '找不到这次测试。');
          cancelRun(loaded);
          await store.save(loaded);
          return loaded;
        });
        sendJson(response, 200, {
          run: toPublicRun(run),
          report: buildReport(run, getAdapter(run.target.protocol).capabilities),
        });
        return;
      }

      const runMatch = /^\/api\/runs\/([^/]+)$/.exec(pathname);
      if (runMatch && method === 'GET') {
        const run = await store.get(decodeURIComponent(runMatch[1]));
        if (!run) throw new HttpError(404, 'run_not_found', '找不到这次测试。');
        sendJson(response, 200, {
          run: toPublicRun(run),
          report: buildReport(run, getAdapter(run.target.protocol).capabilities),
        });
        return;
      }
      if (runMatch && method === 'DELETE') {
        const deleted = await store.delete(decodeURIComponent(runMatch[1]));
        if (!deleted) throw new HttpError(404, 'run_not_found', '找不到这次测试。');
        sendJson(response, 200, { ok: true });
        return;
      }

      if (pathname.startsWith('/api/')) {
        throw new HttpError(404, 'not_found', '接口不存在。');
      }

      if (method !== 'GET' && method !== 'HEAD') {
        throw new HttpError(405, 'method_not_allowed', '请求方法不允许。');
      }
      await serveStatic(pathname, request.method === 'HEAD', response, options.webDirectory);
    } catch (error) {
      if (error instanceof HttpError) {
        sendJson(response, error.status, { error: { code: error.code, message: error.message } });
        return;
      }
      if (error && typeof error === 'object' && 'kind' in error && 'message' in error) {
        const kind = String((error as { kind: unknown }).kind);
        const message = String((error as { message: unknown }).message);
        if (kind === 'invalid_input' || kind === 'insecure_transport' || kind === 'blocked_target') {
          sendJson(response, 400, { error: { code: kind, message } });
          return;
        }
      }
      console.error('Unhandled request error');
      if (!response.headersSent) {
        sendJson(response, 500, { error: { code: 'internal_error', message: '服务器内部错误。' } });
      } else {
        response.end();
      }
    }
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(options.port ?? 0, options.host ?? '127.0.0.1');
  });
  const port = (server.address() as AddressInfo).port;
  return {
    server,
    url: `http://127.0.0.1:${port}`,
    store,
    close: () =>
      new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
}

async function serveStatic(
  pathname: string,
  headOnly: boolean,
  response: http.ServerResponse,
  webDirectory: string,
): Promise<void> {
  const relative = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
  const target = path.resolve(webDirectory, relative);
  const root = path.resolve(webDirectory);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
    throw new HttpError(403, 'forbidden', '路径不允许。');
  }
  let content: Buffer;
  try {
    content = await readFile(target);
  } catch {
    throw new HttpError(404, 'not_found', '页面不存在。');
  }
  response.writeHead(200, {
    ...baseHeaders(),
    'content-type': MIME_TYPES[path.extname(target).toLowerCase()] ?? 'application/octet-stream',
    'content-length': content.length,
  });
  if (headOnly) response.end();
  else response.end(content);
}

export function offlinePolicyFromEnv(): RuntimePolicy {
  const timeout = Number(process.env.MST_TIMEOUT_MS ?? 110000);
  return {
    allowPrivateNetwork: true,
    allowInsecureHttp: true,
    allowedPorts: null,
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? Math.min(timeout, 120000) : 110000,
    maxResponseBytes: 8 * 1024 * 1024,
  };
}

export async function main(): Promise<void> {
  const bundledRuntime = Boolean((process.versions as Record<string, string | undefined>).bun);
  const appRoot = bundledRuntime ? path.dirname(process.execPath) : process.cwd();
  const webDirectory =
    process.env.MST_WEB_DIR ??
    (bundledRuntime
      ? path.join(appRoot, 'web')
      : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web'));
  const dataDirectory = process.env.MST_DATA_DIR ?? path.join(appRoot, 'data');
  const port = Number(process.env.MST_PORT ?? 8787);
  let instance: OfflineServer | undefined;
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forcedExit = setTimeout(() => process.exit(0), 1000);
    forcedExit.unref();
    void instance
      ?.close()
      .then(() => process.exit(0))
      .catch(() => process.exit(1));
  };
  const serverOptions = {
    dataDirectory,
    webDirectory,
    policy: offlinePolicyFromEnv(),
    onQuit: shutdown,
  };
  try {
    instance = await createOfflineServer({
      ...serverOptions,
      port: Number.isFinite(port) ? port : 8787,
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
    if (await isExistingOfflineServer(port)) {
      openBrowser(`http://127.0.0.1:${port}`);
      return;
    }
    instance = await createOfflineServer({ ...serverOptions, port: 0 });
  }
  openBrowser(instance.url);
  console.log(`模型测试离线版：${instance.url}`);
  console.log(`数据目录：${dataDirectory}`);
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

function openBrowser(url: string): void {
  if (process.env.MST_NO_OPEN === '1') return;
  let command: string;
  let args: string[];
  if (process.platform === 'win32') {
    command = 'cmd.exe';
    args = ['/d', '/c', 'start', '', url];
  } else if (process.platform === 'darwin') {
    command = 'open';
    args = [url];
  } else {
    command = 'xdg-open';
    args = [url];
  }
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
  } catch {
    // The URL is still printed for terminals where opening a browser is unavailable.
  }
}

async function isExistingOfflineServer(port: number): Promise<boolean> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/config`, {
      signal: AbortSignal.timeout(1500),
    });
    const config = (await response.json()) as { mode?: unknown; appName?: unknown };
    return config.mode === 'offline' && config.appName === APP_NAME;
  } catch {
    return false;
  }
}

if (isMainThread && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
