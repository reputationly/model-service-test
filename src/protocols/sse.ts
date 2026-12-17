export interface SseEvent {
  event: string;
  data: string;
}

/**
 * Parses server-sent events. A trailing event without a blank line is still
 * returned at end-of-stream, which matches how some compatible providers behave.
 */
export async function* parseSse(stream: AsyncIterable<Buffer>): AsyncGenerator<SseEvent> {
  const decoder = new TextDecoder();
  let buffer = '';
  const emit = (block: string): SseEvent | null => {
    let event = '';
    const dataLines: string[] = [];
    for (const rawLine of block.split(/\r?\n/)) {
      if (!rawLine || rawLine.startsWith(':')) {
        continue;
      }
      const colon = rawLine.indexOf(':');
      const field = colon === -1 ? rawLine : rawLine.slice(0, colon);
      let value = colon === -1 ? '' : rawLine.slice(colon + 1);
      if (value.startsWith(' ')) {
        value = value.slice(1);
      }
      if (field === 'event') {
        event = value;
      } else if (field === 'data') {
        dataLines.push(value);
      }
    }
    return dataLines.length > 0 ? { event, data: dataLines.join('\n') } : null;
  };

  for await (const chunk of stream) {
    buffer += decoder.decode(chunk, { stream: true });
    while (true) {
      const match = /\r?\n\r?\n/.exec(buffer);
      if (!match || match.index === undefined) {
        break;
      }
      const block = buffer.slice(0, match.index);
      buffer = buffer.slice(match.index + match[0].length);
      const parsed = emit(block);
      if (parsed) {
        yield parsed;
      }
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    const parsed = emit(buffer.trim());
    if (parsed) {
      yield parsed;
    }
  }
}
