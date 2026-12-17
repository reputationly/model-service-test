import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSse } from '../src/protocols/sse.js';

async function* chunks(parts: string[]): AsyncGenerator<Buffer> {
  for (const part of parts) {
    yield Buffer.from(part, 'utf8');
  }
}

test('SSE parser handles chunk boundaries, event names and comments', async () => {
  const events = [];
  for await (const event of parseSse(
    chunks([
      'event: message_start\nda',
      'ta: {"a":',
      '1}\n\n: keep-alive\n\n',
      'data: first\ndata: second\n\n',
      'data: last',
    ]),
  )) {
    events.push(event);
  }
  assert.deepEqual(events, [
    { event: 'message_start', data: '{"a":1}' },
    { event: '', data: 'first\nsecond' },
    { event: '', data: 'last' },
  ]);
});
