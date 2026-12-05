import { LlmClient, type LlmRequest, type LlmResponse, type LlmToolUseBlock } from "../../src/intelligence/llm/llm-client";

export type Script = (req: LlmRequest, turn: number) => LlmResponse;

/** Deterministic stand-in for the Anthropic API: replays a script and records every request. */
export class FakeLlm extends LlmClient {
  readonly model = "fake-llm";
  readonly requests: LlmRequest[] = [];
  constructor(private script: Script) {
    super();
  }
  setScript(script: Script): void {
    this.script = script;
    this.requests.length = 0;
  }
  async complete(req: LlmRequest): Promise<LlmResponse> {
    this.requests.push(structuredClone(req));
    return this.script(req, this.requests.length - 1);
  }
}

let seq = 0;
export const toolUse = (name: string, input: unknown): LlmResponse => ({
  content: [{ type: "tool_use", id: `toolu_${++seq}`, name, input } satisfies LlmToolUseBlock],
  stopReason: "tool_use",
  usage: { inputTokens: 100, outputTokens: 20 },
});

/** Parses the JSON content of the most recent tool_result in the conversation. */
export function lastToolResult(req: LlmRequest): unknown {
  for (let i = req.messages.length - 1; i >= 0; i--) {
    const m = req.messages[i];
    if (m?.role === "user" && Array.isArray(m.content)) {
      const r = m.content.find((b) => b.type === "tool_result");
      if (r && r.type === "tool_result") return JSON.parse(r.content);
    }
  }
  throw new Error("no tool_result in conversation");
}
