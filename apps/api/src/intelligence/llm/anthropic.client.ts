import Anthropic from "@anthropic-ai/sdk";
import type { ContentBlock, MessageParam, Tool, ToolChoice } from "@anthropic-ai/sdk/resources/messages";
import { Inject, Injectable } from "@nestjs/common";
import { APP_CONFIG } from "../../config/config.module";
import { type AppConfig } from "../../config/env.schema";
import {
  LlmClient,
  LlmClientFactory,
  type LlmMessage,
  LlmProviderError,
  type LlmRequest,
  type LlmResponse,
  type LlmTextBlock,
  type LlmToolUseBlock,
} from "./llm-client";

export class AnthropicLlmClient extends LlmClient {
  private readonly client: Anthropic;

  constructor(apiKey: string, readonly model: string) {
    super();
    // Key comes from validated config only; never logged.
    this.client = new Anthropic({ apiKey, maxRetries: 2, timeout: 90_000 });
  }

  async complete(req: LlmRequest): Promise<LlmResponse> {
    const tools: Tool[] = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: { ...t.inputSchema, type: "object" } }));
    const toolChoice: ToolChoice = req.toolChoice;
    try {
      const res = await this.client.messages.create({
        model: this.model,
        max_tokens: req.maxTokens,
        system: req.system,
        messages: req.messages.map(toParam),
        tools,
        tool_choice: toolChoice,
      });
      return {
        content: res.content.flatMap(fromBlock),
        stopReason: res.stop_reason ?? null,
        usage: { inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens },
      };
    } catch (err) {
      if (err instanceof Anthropic.APIError) {
        const status: unknown = err.status;
        throw new LlmProviderError(`Anthropic API error ${typeof status === "number" ? status : ""}`.trim(), typeof status === "number" ? status : undefined);
      }
      throw new LlmProviderError(err instanceof Error ? err.message : "Anthropic request failed");
    }
  }
}

function toParam(m: LlmMessage): MessageParam {
  if (m.role === "user") {
    if (typeof m.content === "string") return { role: "user", content: m.content };
    return {
      role: "user",
      content: m.content.map((b) =>
        b.type === "text" ? { type: "text", text: b.text } : { type: "tool_result", tool_use_id: b.tool_use_id, content: b.content, is_error: b.is_error ?? false },
      ),
    };
  }
  return {
    role: "assistant",
    content: m.content.map((b) => (b.type === "text" ? { type: "text", text: b.text } : { type: "tool_use", id: b.id, name: b.name, input: b.input })),
  };
}

function fromBlock(b: ContentBlock): (LlmTextBlock | LlmToolUseBlock)[] {
  if (b.type === "text") return [{ type: "text", text: b.text }];
  if (b.type === "tool_use") return [{ type: "tool_use", id: b.id, name: b.name, input: b.input }];
  return []; // thinking / server-tool blocks are not used by this pipeline
}

@Injectable()
export class AnthropicLlmClientFactory extends LlmClientFactory {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    super();
  }
  create(): LlmClient | null {
    return this.config.ANTHROPIC_API_KEY ? new AnthropicLlmClient(this.config.ANTHROPIC_API_KEY, this.config.ANTHROPIC_MODEL) : null;
  }
}
