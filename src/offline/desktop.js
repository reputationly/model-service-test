import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

function resolveWorkerPath() {
  // Bun 1.3.x on Windows stores compiled virtual entrypoints with forward slashes
  // (B:/~BUN/root/...), while passing a file:// URL to Worker converts it to backslashes.
  return fileURLToPath(new URL('./worker-boot.js', import.meta.url)).replace(/\\/g, '/');
}

async function runDesktop() {
  const worker = new Worker(resolveWorkerPath());
  const url = await waitForServer(worker);
  worker.on('message', (message) => {
    if (message?.type === 'quit') process.exit(0);
  });

  if (process.env.MST_DESKTOP_HEADLESS === '1') {
    let shuttingDown = false;
    const shutdown = () => {
      if (shuttingDown) return;
      shuttingDown = true;
      worker.postMessage({ type: 'shutdown' });
      const forceTimer = setTimeout(() => {
        void worker.terminate().finally(() => process.exit(0));
      }, 5000);
      forceTimer.unref?.();
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    worker.once('exit', (code) => {
      process.exit(code ?? 0);
    });
    return;
  }

  try {
    const { Webview, SizeHint } = await import('webview-bun');
    const webview = new Webview(false, {
      width: 1280,
      height: 860,
      hint: SizeHint.NONE,
    });
    webview.title = '模型测试';
    webview.navigate(url);
    webview.bind('mstDesktopQuit', () => {
      process.exit(0);
    });
    webview.run();
  } catch (error) {
    console.error('无法打开模型测试窗口：', error);
  } finally {
    await worker.terminate().catch(() => {});
  }
  process.exit(0);
}

function waitForServer(worker) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('离线服务启动超时。'));
    }, 15000);
    const cleanup = () => {
      clearTimeout(timer);
      worker.off('message', onMessage);
      worker.off('error', onError);
    };
    const onMessage = (message) => {
      if (message?.type === 'ready' && message.url) {
        cleanup();
        resolve(message.url);
      } else if (message?.type === 'error') {
        cleanup();
        reject(new Error(message.message ?? '离线服务启动失败。'));
      }
    };
    const onError = (error) => {
      cleanup();
      reject(error);
    };
    worker.on('message', onMessage);
    worker.on('error', onError);
  });
}

try {
  await runDesktop();
} catch (error) {
  console.error('模型测试启动失败：', error);
  process.exit(1);
}
