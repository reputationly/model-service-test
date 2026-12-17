import type { ProtocolAdapter, ProtocolCapabilities, ProtocolId } from '../core/types.js';
import { anthropicMessagesAdapter } from './anthropic-messages.js';
import { geminiGenerateContentAdapter } from './gemini-generate-content.js';
import { openAIChatAdapter } from './openai-chat.js';
import { openAIResponsesAdapter } from './openai-responses.js';

export const ADAPTERS: Record<ProtocolId, ProtocolAdapter> = {
  'openai-chat': openAIChatAdapter,
  'openai-responses': openAIResponsesAdapter,
  'anthropic-messages': anthropicMessagesAdapter,
  'gemini-generate-content': geminiGenerateContentAdapter,
};

export const PROTOCOL_CAPABILITIES: ProtocolCapabilities[] = Object.values(ADAPTERS).map(
  (adapter) => adapter.capabilities,
);

export function getAdapter(protocol: ProtocolId): ProtocolAdapter {
  return ADAPTERS[protocol];
}
