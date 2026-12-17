import { handleRunnerRequest, type RunnerEnv } from './runner.js';

interface EdgeOneContext {
  request: Request;
  env?: Record<string, string | undefined>;
}

/**
 * Separate EdgeOne Makers project entry for the arbitrary-address Runner.
 * Its environment must not contain database, new-api or evaluator secrets.
 */
export async function onRequest(context: EdgeOneContext): Promise<Response> {
  const env = {
    ...(process.env as Record<string, string | undefined>),
    ...(context.env ?? {}),
  } as RunnerEnv;
  return handleRunnerRequest(context.request, env);
}

export default onRequest;
