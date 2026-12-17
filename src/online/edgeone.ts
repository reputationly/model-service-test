import { createOnlineHandler, type OnlineEnv } from './handler.js';
import { PostgresOnlineStore } from './store.js';

interface EdgeOneContext {
  request: Request;
  env?: Record<string, string | undefined>;
  server?: { region?: string };
}

function storeFor(env: OnlineEnv) {
  const url = env.MST_PG_URL ?? env.MY_PG_URL;
  const secret = env.MST_PG_SECRET_KEY ?? env.MY_PG_SECRET_KEY;
  if (!url || !secret) return null;
  return new PostgresOnlineStore(url, secret);
}

/**
 * EdgeOne Makers Cloud Functions catch-all API entry.
 * Deploy this project's `cloud-functions` directory with the static web assets.
 */
export async function onRequest(context: EdgeOneContext): Promise<Response> {
  const env = {
    ...(process.env as Record<string, string | undefined>),
    ...(context.env ?? {}),
  };
  const handler = createOnlineHandler({
    env,
    store: storeFor(env),
  });
  return handler(context.request);
}

export default onRequest;
