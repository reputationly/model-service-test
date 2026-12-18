import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openHttpStream, parseAndValidateBaseUrl } from '../src/core/http.js';
import { looksLikeUnsupportedInput } from '../src/core/errors.js';
import type { RuntimePolicy } from '../src/core/types.js';
import { sleep, startMockServer } from './helpers.js';

const basePolicy: RuntimePolicy = {
  allowPrivateNetwork: true,
  allowInsecureHttp: true,
  allowedPorts: null,
  timeoutMs: 1000,
  maxResponseBytes: 1024 * 1024,
};

test('private IP and localhost are blocked when private targets are not allowed', async () => {
  const server = await startMockServer(() => ({ chunks: ['ok'] }));
  try {
    for (const address of [`http://127.0.0.1:${new URL(server.url).port}/test`, `http://localhost:${new URL(server.url).port}/test`]) {
      await assert.rejects(
        openHttpStream({
          url: address,
          method: 'POST',
          body: '{}',
          policy: { ...basePolicy, allowPrivateNetwork: false },
        }),
        (error: unknown) => (error as { kind?: string }).kind === 'blocked_target',
      );
    }
    assert.equal(server.requests.length, 0);
  } finally {
    await server.close();
  }
});

test('base URLs reject credentials, query strings and disallowed schemes', () => {
  assert.throws(
    () => parseAndValidateBaseUrl('https://user:pass@example.com/v1', basePolicy),
    (error: unknown) => (error as { kind?: string }).kind === 'invalid_input',
  );
  assert.throws(
    () => parseAndValidateBaseUrl('https://example.com/v1?key=secret', basePolicy),
    (error: unknown) => (error as { kind?: string }).kind === 'invalid_input',
  );
  assert.throws(
    () => parseAndValidateBaseUrl('file:///etc/passwd', basePolicy),
    (error: unknown) => (error as { kind?: string }).kind === 'invalid_input',
  );
});

test('plain HTTP is rejected unless the deployment explicitly allows it', () => {
  assert.throws(
    () =>
      parseAndValidateBaseUrl('http://example.com/v1', {
        ...basePolicy,
        allowInsecureHttp: false,
      }),
    (error: unknown) => (error as { kind?: string }).kind === 'insecure_transport',
  );
});

test('port allowlist is enforced', () => {
  assert.throws(
    () =>
      parseAndValidateBaseUrl('http://example.com:12345/v1', {
        ...basePolicy,
        allowedPorts: [443, 8443],
      }),
    (error: unknown) => (error as { kind?: string }).kind === 'blocked_target',
  );
});

test('request timeout covers waiting for the response body', async () => {
  const server = await startMockServer(() => ({
    headers: { 'content-type': 'application/json' },
    chunks: ['{}'],
    delayMs: 100,
  }));
  try {
    await assert.rejects(
      openHttpStream({
        url: server.url,
        method: 'POST',
        body: '{}',
        policy: { ...basePolicy, timeoutMs: 30 },
      }).then(async (response) => {
        for await (const _chunk of response.stream) {
          // Force consumption of the delayed response body.
        }
      }),
      (error: unknown) => (error as { kind?: string }).kind === 'timeout',
    );
  } finally {
    await server.close();
  }
});

test('valid public-only policy still permits an explicitly private local test target', async () => {
  const server = await startMockServer(() => ({
    headers: { 'content-type': 'text/plain' },
    chunks: ['hello'],
  }));
  try {
    const response = await openHttpStream({
      url: `${server.url}/test`,
      method: 'POST',
      body: '{}',
      policy: basePolicy,
    });
    assert.equal(response.statusCode, 200);
    let body = '';
    for await (const chunk of response.stream) body += chunk.toString();
    assert.equal(body, 'hello');
    await sleep(1);
  } finally {
    await server.close();
  }
});

test('explicit audio rejection wording is classified as unsupported input', () => {
  assert.equal(
    looksLikeUnsupportedInput(
      400,
      'At most 0 audio(s) may be provided in one prompt. (parameter=audio)',
    ),
    true,
  );
  assert.equal(looksLikeUnsupportedInput(400, 'Invalid API key'), false);
});
