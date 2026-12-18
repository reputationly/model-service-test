import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parentPort } from 'node:worker_threads';
import { createOfflineServer, offlinePolicyFromEnv, type OfflineServer } from './server.js';

if (!parentPort) throw new Error('Desktop worker requires a parent thread');

type WorkerMessage =
  | { type: 'ready'; url: string }
  | { type: 'error'; message: string }
  | { type: 'quit' };

const portMessage = parentPort;
const bundledRuntime = Boolean((process.versions as Record<string, string | undefined>).bun);
const appRoot = bundledRuntime ? path.dirname(process.execPath) : process.cwd();
const webDirectory =
  process.env.MST_WEB_DIR ??
  (bundledRuntime
    ? path.join(appRoot, 'web')
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web'));
const dataDirectory = process.env.MST_DATA_DIR ?? path.join(appRoot, 'data');
const requestedPort = Number(process.env.MST_PORT ?? 8787);
const port = Number.isFinite(requestedPort) && requestedPort >= 0 ? requestedPort : 8787;

async function isExistingOfflineServer(): Promise<boolean> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/config`, {
      signal: AbortSignal.timeout(1500),
    });
    const config = (await response.json()) as { mode?: unknown };
    return config.mode === 'offline';
  } catch {
    return false;
  }
}

let instance: OfflineServer | undefined;
try {
  try {
    instance = await createOfflineServer({
      dataDirectory,
      webDirectory,
      policy: offlinePolicyFromEnv(),
      host: '127.0.0.1',
      port,
      onQuit: () => portMessage.postMessage({ type: 'quit' } satisfies WorkerMessage),
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
    if (await isExistingOfflineServer()) {
      portMessage.postMessage({ type: 'ready', url: `http://127.0.0.1:${port}` } satisfies WorkerMessage);
    } else {
      instance = await createOfflineServer({
        dataDirectory,
        webDirectory,
        policy: offlinePolicyFromEnv(),
        host: '127.0.0.1',
        port: 0,
        onQuit: () => portMessage.postMessage({ type: 'quit' } satisfies WorkerMessage),
      });
    }
  }
  if (instance) {
    portMessage.postMessage({ type: 'ready', url: instance.url } satisfies WorkerMessage);
  }
  portMessage.on('message', (message: { type?: string }) => {
    if (message?.type === 'shutdown') {
      if (instance) void instance.close().finally(() => process.exit(0));
      else process.exit(0);
    }
  });
} catch (error) {
  portMessage.postMessage({
    type: 'error',
    message: error instanceof Error ? error.message : '离线服务启动失败',
  } satisfies WorkerMessage);
  process.exit(1);
}
