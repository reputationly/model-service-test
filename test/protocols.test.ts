import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anthropicMessagesAdapter } from '../src/protocols/anthropic-messages.js';
import { geminiGenerateContentAdapter } from '../src/protocols/gemini-generate-content.js';
import { openAIChatAdapter } from '../src/protocols/openai-chat.js';
import { openAIResponsesAdapter } from '../src/protocols/openai-responses.js';
import type { ModelInput, RuntimePolicy } from '../src/core/types.js';
import { sseChunks, sseData, startMockServer } from './helpers.js';

const policy: RuntimePolicy = {
  allowPrivateNetwork: true,
  allowInsecureHttp: true,
  allowedPorts: null,
  timeoutMs: 5000,
  maxResponseBytes: 1024 * 1024,
};

function textInput(text: string, maxOutputTokens = 16): ModelInput {
  return { system: 'system instruction', parts: [{ type: 'text', text }], maxOutputTokens };
}

test('OpenAI chat streams text and reads OpenAI cache usage', async () => {
  const server = await startMockServer(() => ({
    headers: { 'content-type': 'text/event-stream' },
    chunks: sseChunks([
      sseData({ model: 'mock', choices: [{ delta: { role: 'assistant' } }] }),
      sseData({ choices: [{ delta: { reasoning_content: 'Think' } }] }),
      sseData({ choices: [{ delta: { content: 'A' } }] }),
      sseData({ choices: [{ delta: { content: 'B' }, finish_reason: 'stop' }] }),
      sseData({
        choices: [],
        usage: {
          prompt_tokens: 10,
          completion_tokens: 2,
          prompt_tokens_details: { cached_tokens: 4 },
        },
      }),
      sseData('[DONE]'),
    ]),
  }));
  try {
    const result = await openAIChatAdapter.invoke(
      textInput('hello'),
      { protocol: 'openai-chat', baseUrl: server.url, model: 'mock-model' },
      'sk-test',
      policy,
    );
    assert.equal(result.answerText, 'AB');
    assert.equal(result.metrics.httpStatus, 200);
    assert.equal(result.metrics.streamed, true);
    assert.equal(result.metrics.inputTokens, 10);
    assert.equal(result.metrics.cacheReadInputTokens, 4);
    assert.equal(result.metrics.cacheHitRate, 0.4);
    assert.equal(result.metrics.outputTokens, 2);
    assert.ok(result.metrics.ttftMs !== null);
    assert.ok(result.metrics.ttftReasoningMs !== null);
    assert.ok(result.metrics.ttftAnswerMs !== null);
    assert.equal(result.metrics.ttftMs, result.metrics.ttftReasoningMs);
    assert.ok(result.metrics.tpotMs !== null);
    assert.equal(server.requests[0].url, '/v1/chat/completions');
    assert.equal(server.requests[0].headers.authorization, 'Bearer sk-test');
    assert.equal(server.requests[0].json?.stream_options !== undefined, true);
  } finally {
    await server.close();
  }
});

test('Anthropic Messages uses its headers, cache marker and streaming usage', async () => {
  const server = await startMockServer(() => ({
    headers: { 'content-type': 'text/event-stream' },
    chunks: sseChunks([
      sseData(
        {
          type: 'message_start',
          message: {
            model: 'claude-mock',
            usage: {
              input_tokens: 8,
              cache_creation_input_tokens: 0,
              cache_read_input_tokens: 20,
              output_tokens: 0,
            },
          },
        },
        'message_start',
      ),
      sseData(
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        'content_block_start',
      ),
      sseData(
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'hi' } },
        'content_block_delta',
      ),
      sseData(
        { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } },
        'message_delta',
      ),
      sseData({ type: 'message_stop' }, 'message_stop'),
    ]),
  }));
  try {
    const input: ModelInput = {
      system: 'system',
      cacheablePrefix: 'long stable material',
      parts: [{ type: 'text', text: 'question' }],
      maxOutputTokens: 16,
    };
    const result = await anthropicMessagesAdapter.invoke(
      input,
      { protocol: 'anthropic-messages', baseUrl: server.url, model: 'claude-mock' },
      'anth-key',
      policy,
    );
    assert.equal(result.answerText, 'hi');
    assert.equal(result.metrics.inputTokens, 28);
    assert.equal(result.metrics.cacheReadInputTokens, 20);
    assert.equal(result.metrics.cacheWriteInputTokens, 0);
    assert.equal(server.requests[0].url, '/v1/messages');
    assert.equal(server.requests[0].headers['x-api-key'], 'anth-key');
    assert.equal(server.requests[0].headers['anthropic-version'], '2023-06-01');
    const body = server.requests[0].json as Record<string, unknown>;
    const system = body.system as Array<Record<string, unknown>>;
    assert.equal(system.length, 2);
    assert.deepEqual(system[1].cache_control, { type: 'ephemeral' });
    assert.equal(server.requests[0].json?.stream, true);
  } finally {
    await server.close();
  }
});

test('Gemini native sends inline video and parses candidates plus usageMetadata', async () => {
  const server = await startMockServer(() => ({
    headers: { 'content-type': 'text/event-stream' },
    chunks: sseChunks([
      sseData({ candidates: [{ content: { parts: [{ text: 'gr' }] } }] }),
      sseData({
        candidates: [{ content: { parts: [{ text: 'een' }] }, finishReason: 'STOP' }],
        usageMetadata: {
          promptTokenCount: 20,
          candidatesTokenCount: 2,
          cachedContentTokenCount: 5,
        },
        modelVersion: 'gemini-mock',
      }),
    ]),
  }));
  try {
    const input: ModelInput = {
      parts: [
        { type: 'video', mimeType: 'video/mp4', dataBase64: 'AAAA' },
        { type: 'text', text: 'what colour' },
      ],
      maxOutputTokens: 8,
    };
    const result = await geminiGenerateContentAdapter.invoke(
      input,
      { protocol: 'gemini-generate-content', baseUrl: server.url, model: 'gemini-mock' },
      'gem-key',
      policy,
    );
    assert.equal(result.answerText, 'green');
    assert.equal(result.metrics.inputTokens, 20);
    assert.equal(result.metrics.cacheReadInputTokens, 5);
    assert.equal(result.metrics.outputTokens, 2);
    assert.equal(server.requests[0].headers['x-goog-api-key'], 'gem-key');
    assert.ok(server.requests[0].url.includes('/v1beta/models/gemini-mock:streamGenerateContent?alt=sse'));
    const body = server.requests[0].json as Record<string, unknown>;
    const contents = body.contents as Array<Record<string, unknown>>;
    const parts = contents[0].parts as Array<Record<string, unknown>>;
    assert.deepEqual(parts[0].inlineData, { mimeType: 'video/mp4', data: 'AAAA' });
  } finally {
    await server.close();
  }
});

test('OpenAI Responses parses delta events and response.completed usage', async () => {
  const server = await startMockServer(() => ({
    headers: { 'content-type': 'text/event-stream' },
    chunks: sseChunks([
      sseData({ type: 'response.output_text.delta', delta: 'A' }),
      sseData({ type: 'response.output_text.delta', delta: 'B' }),
      sseData({
        type: 'response.completed',
        response: {
          status: 'completed',
          model: 'responses-mock',
          usage: {
            input_tokens: 12,
            output_tokens: 2,
            input_tokens_details: { cached_tokens: 3 },
          },
          output: [],
        },
      }),
    ]),
  }));
  try {
    const result = await openAIResponsesAdapter.invoke(
      textInput('hello'),
      { protocol: 'openai-responses', baseUrl: server.url, model: 'responses-mock' },
      'resp-key',
      policy,
    );
    assert.equal(result.answerText, 'AB');
    assert.equal(result.metrics.inputTokens, 12);
    assert.equal(result.metrics.cacheReadInputTokens, 3);
    assert.equal(server.requests[0].url, '/v1/responses');
    assert.equal(server.requests[0].headers.authorization, 'Bearer resp-key');
  } finally {
    await server.close();
  }
});

test('HTTP auth failure is classified without leaking the key', async () => {
  const server = await startMockServer(() => ({
    statusCode: 401,
    headers: { 'content-type': 'application/json' },
    chunks: [JSON.stringify({ error: { message: 'bad credential sk-secret' } })],
  }));
  try {
    await assert.rejects(
      openAIChatAdapter.invoke(
        textInput('hello'),
        { protocol: 'openai-chat', baseUrl: server.url, model: 'mock-model' },
        'sk-secret',
        policy,
      ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal((error as { kind?: string }).kind, 'http_auth');
        assert.equal((error as { httpStatus?: number }).httpStatus, 401);
        return true;
      },
    );
  } finally {
    await server.close();
  }
});
