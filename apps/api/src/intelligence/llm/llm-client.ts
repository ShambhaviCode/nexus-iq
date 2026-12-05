/** Provider-neutral subset of a tool-calling chat API. Production: Anthropic. Tests: scripted fake. */
export type LlmTextBlock = { type: "text"; text: string };
export type LlmToolUseBlock = { type: "tool_use"; id: string; name: string; input: unknown };
export type LlmToolResultBlock = { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };

export type LlmMessage =
  | { role: "user"; content: string | (LlmTextBlock | LlmToolResultBlock)[] }
  | { role: "assistant"; content: (LlmTextBlock | LlmToolUseBlock)[] };

export interface LlmTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export type LlmToolChoice = { type: "auto" } | { type: "any" } | { type: "tool"; name: string };

export interface LlmRequest {
  system: string;
  messages: LlmMessage[];
  tools: LlmTool[];
  toolChoice: LlmToolChoice;
  maxTokens: number;
}

export interface LlmResponse {
  content: (LlmTextBlock | LlmToolUseBlock)[];
  stopReason: string | null;
  usage: { inputTokens: number; outputTokens: number };
}

export abstract class LlmClient {
  abstract readonly model: string;
  abstract complete(request: LlmRequest): Promise<LlmResponse>;
}

/** Resolves the configured client, or null when no provider is configured (feature reported unavailable). */
export abstract class LlmClientFactory {
  abstract create(): LlmClient | null;
}

export class LlmProviderError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = "LlmProviderError";
  }
}
