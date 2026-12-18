import { createOnlineHandler, type OnlineEnv } from './handler.js';

interface EdgeOneContext {
  request: Request;
  env?: Record<string, string | undefined>;
  server?: { region?: string };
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
  const handler = createOnlineHandler({ env });
  return handler(context.request);
}

export default onRequest;
