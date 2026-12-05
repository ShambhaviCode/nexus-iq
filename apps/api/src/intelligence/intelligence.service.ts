import { Inject, Injectable, Logger } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@nexus/database";
import { type AskIntelligenceRequest, type EvidenceItem, type IntelligenceAnswer, type IntelligenceQueryDto, intelligenceAnswerSchema } from "@nexus/shared";
import { toJsonDocument } from "../common/json";
import { AuditAction, AuditService, type RequestMeta } from "../audit/audit.service";
import { AppError, NotFoundError } from "../common/errors/app-error";
import { APP_CONFIG } from "../config/config.module";
import { type AppConfig } from "../config/env.schema";
import { CompetitiveService } from "../competitive/competitive.service";
import { DraftService } from "../draft/draft.service";
import { PRISMA } from "../infrastructure/prisma/prisma.provider";
import type { WorkspaceScope } from "../workspaces/workspace-scope";
import { EvidenceRegistry, answerConfidence, ungroundedNumbers } from "./evidence";
import { LlmClientFactory, type LlmMessage, LlmProviderError, type LlmToolResultBlock, type LlmToolUseBlock } from "./llm/llm-client";
import { ANALYST_PROMPT } from "./prompts/analyst.v1";
import { type SubmittedAnalysis, ToolExecutor, submitAnalysisSchema, toolDefinitions } from "./tools";

const MAX_TURNS = 8;
const MAX_REPAIRS = 1;

export class AiNotConfiguredError extends AppError {
  constructor() {
    super(503, "AI_PROVIDER_NOT_CONFIGURED", "The AI coach is not configured on this server (ANTHROPIC_API_KEY is not set)");
  }
}

class PipelineError extends Error {
  constructor(public readonly code: "AI_PROVIDER_ERROR" | "AI_OUTPUT_INVALID" | "AI_NO_ANSWER", message: string) {
    super(message);
  }
}

interface ToolCallRecord {
  name: string;
  input: unknown;
  evidenceIds: string[];
  error?: string;
}

/**
 * Evidence-grounded question answering:
 * question → model selects deterministic tools → server executes them (tenant-scoped) and registers
 * evidence → model submits a structured answer → server validates citations and numeric grounding
 * (one repair round) → server computes confidence from cited evidence → persisted and returned.
 */
@Injectable()
export class IntelligenceService {
  private readonly logger = new Logger(IntelligenceService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly llmFactory: LlmClientFactory,
    private readonly tools: ToolExecutor,
    private readonly competitive: CompetitiveService,
    private readonly drafts: DraftService,
    private readonly audit: AuditService,
  ) {}

  status() {
    const client = this.llmFactory.create();
    return client
      ? { available: true, model: client.model, reason: null }
      : { available: false, model: null, reason: "ANTHROPIC_API_KEY is not configured on the API server." };
  }

  async ask(scope: WorkspaceScope, req: AskIntelligenceRequest, meta: RequestMeta): Promise<IntelligenceQueryDto> {
    scope.require("COACH");
    const client = this.llmFactory.create();
    if (!client) throw new AiNotConfiguredError();

    // Resolve user-selected context up front (also proves it belongs to this workspace).
    const contextLines: string[] = [];
    if (req.teamId) contextLines.push(`Focus team: ${(await this.competitive.assertTeam(scope, req.teamId)).name} (teamId ${req.teamId})`);
    if (req.opponentTeamId) contextLines.push(`Opponent: ${(await this.competitive.assertTeam(scope, req.opponentTeamId)).name} (teamId ${req.opponentTeamId})`);
    if (req.draftScenarioId) contextLines.push(`Draft scenario: "${(await this.drafts.loadSeries(scope, req.draftScenarioId)).name}" (scenarioId ${req.draftScenarioId})`);

    const started = Date.now();
    const evidence = new EvidenceRegistry();
    const toolCalls: ToolCallRecord[] = [];
    const usage = { input: 0, output: 0 };
    let answer: IntelligenceAnswer | null = null;
    let errorCode: string | null = null;

    try {
      answer = await this.runLoop(scope, client, req.question, contextLines, evidence, toolCalls, usage);
    } catch (err) {
      if (err instanceof PipelineError) errorCode = err.code;
      else if (err instanceof LlmProviderError) errorCode = "AI_PROVIDER_ERROR";
      else throw err;
      this.logger.warn({ errorCode, message: err instanceof Error ? err.message : "" }, "Intelligence query failed");
    }

    const row = await this.prisma.intelligenceQuery.create({
      data: {
        workspaceId: scope.workspaceId,
        userId: scope.userId,
        question: req.question,
        context: { teamId: req.teamId ?? null, opponentTeamId: req.opponentTeamId ?? null, draftScenarioId: req.draftScenarioId ?? null },
        status: answer ? "SUCCEEDED" : "FAILED",
        promptId: ANALYST_PROMPT.id,
        promptVersion: ANALYST_PROMPT.version,
        promptHash: ANALYST_PROMPT.hash,
        model: client.model,
        toolCalls: toJsonDocument(toolCalls),
        evidence: toJsonDocument(evidence.all()),
        answer: answer ? toJsonDocument(answer) : undefined,
        confidence: answer?.confidence ?? null,
        errorCode,
        inputTokens: usage.input,
        outputTokens: usage.output,
        latencyMs: Date.now() - started,
      },
    });
    await this.audit.record(
      AuditAction.IntelligenceQueried,
      { workspaceId: scope.workspaceId, organizationId: scope.organizationId, actorUserId: scope.userId, entityType: "intelligence_query", entityId: row.id, metadata: { status: row.status, model: client.model } },
      meta,
    );
    return toDto(row);
  }

  async list(scope: WorkspaceScope, page: number, pageSize: number) {
    scope.require("VIEWER");
    const where = { workspaceId: scope.workspaceId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.intelligenceQuery.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.intelligenceQuery.count({ where }),
    ]);
    return { items: rows.map(toDto), total, page, pageSize };
  }

  async get(scope: WorkspaceScope, id: string): Promise<IntelligenceQueryDto> {
    scope.require("VIEWER");
    const row = await this.prisma.intelligenceQuery.findFirst({ where: { id, workspaceId: scope.workspaceId } });
    if (!row) throw new NotFoundError("INTELLIGENCE_QUERY_NOT_FOUND", "Query not found");
    return toDto(row);
  }

  private async runLoop(
    scope: WorkspaceScope,
    client: NonNullable<ReturnType<LlmClientFactory["create"]>>,
    question: string,
    context: string[],
    evidence: EvidenceRegistry,
    toolCalls: ToolCallRecord[],
    usage: { input: number; output: number },
  ): Promise<IntelligenceAnswer> {
    const messages: LlmMessage[] = [
      {
        role: "user",
        content: `${context.length ? `Context selected by the user:\n${context.map((c) => `- ${c}`).join("\n")}\n\n` : ""}Question: ${question}`,
      },
    ];
    const tools = toolDefinitions();
    let repairs = 0;

    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const mustFinish = turn === MAX_TURNS - 1;
      const res = await client.complete({
        system: ANALYST_PROMPT.text,
        messages,
        tools,
        toolChoice: mustFinish ? { type: "tool", name: "submit_analysis" } : { type: "auto" },
        maxTokens: this.config.ANTHROPIC_MAX_TOKENS,
      });
      usage.input += res.usage.inputTokens;
      usage.output += res.usage.outputTokens;
      messages.push({ role: "assistant", content: res.content });

      const uses = res.content.filter((b): b is LlmToolUseBlock => b.type === "tool_use");
      if (uses.length === 0) {
        if (repairs >= MAX_REPAIRS) throw new PipelineError("AI_NO_ANSWER", "Model ended without submitting an analysis");
        repairs++;
        messages.push({ role: "user", content: "You must finish by calling submit_analysis with evidence-cited findings." });
        continue;
      }

      const results: LlmToolResultBlock[] = [];
      for (const use of uses) {
        if (use.name === "submit_analysis") {
          const verdict = this.validate(use.input, evidence);
          if (verdict.ok) return verdict.answer;
          if (repairs >= MAX_REPAIRS) {
            const salvaged = this.salvage(use.input, evidence);
            if (salvaged) return salvaged;
            throw new PipelineError("AI_OUTPUT_INVALID", verdict.errors.join("; "));
          }
          repairs++;
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: `Rejected. Fix these problems and call submit_analysis again:\n- ${verdict.errors.join("\n- ")}` });
          continue;
        }
        try {
          const { result, evidenceIds } = await this.tools.execute(scope, use.name, use.input, evidence);
          toolCalls.push({ name: use.name, input: use.input, evidenceIds });
          results.push({ type: "tool_result", tool_use_id: use.id, content: JSON.stringify(result) });
        } catch (err) {
          const message = err instanceof AppError ? `${err.code}: ${err.message}` : err instanceof Error && err.name === "ZodError" ? `Invalid tool input: ${err.message}` : "Tool failed";
          if (!(err instanceof AppError) && !(err instanceof Error && err.name === "ZodError")) this.logger.error({ err, tool: use.name }, "Tool execution failed");
          toolCalls.push({ name: use.name, input: use.input, evidenceIds: [], error: message });
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: message });
        }
      }
      messages.push({ role: "user", content: results });
    }
    throw new PipelineError("AI_NO_ANSWER", "Model did not finish within the turn limit");
  }

  private validate(input: unknown, evidence: EvidenceRegistry): { ok: true; answer: IntelligenceAnswer } | { ok: false; errors: string[] } {
    const parsed = submitAnalysisSchema.safeParse(input);
    if (!parsed.success) return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
    const a = parsed.data;
    const errors: string[] = [];
    const check = (where: string, text: string, ids: string[]) => {
      const unknown = ids.filter((id) => !evidence.has(id));
      if (unknown.length) errors.push(`${where} cites unknown evidence ${unknown.join(", ")}`);
      const cited = ids.map((id) => evidence.get(id)).filter((e): e is EvidenceItem => e !== undefined);
      const bad = ungroundedNumbers(text, cited);
      if (bad.length) errors.push(`${where} contains figures not found in its cited evidence: ${bad.join(", ")}`);
    };
    a.findings.forEach((f, i) => check(`findings[${i}]`, f.statement, f.evidenceIds));
    a.recommendations.forEach((r, i) => check(`recommendations[${i}]`, `${r.action} ${r.rationale}`, r.evidenceIds));
    if (errors.length) return { ok: false, errors };
    return { ok: true, answer: this.finalize(a, evidence, []) };
  }

  /** After the repair budget: keep only fully grounded items and say what was dropped. */
  private salvage(input: unknown, evidence: EvidenceRegistry): IntelligenceAnswer | null {
    const parsed = submitAnalysisSchema.safeParse(input);
    if (!parsed.success) return null;
    const grounded = (text: string, ids: string[]) => {
      if (!ids.every((id) => evidence.has(id))) return false;
      const cited = ids.map((id) => evidence.get(id)).filter((e): e is EvidenceItem => e !== undefined);
      return ungroundedNumbers(text, cited).length === 0;
    };
    const findings = parsed.data.findings.filter((f) => grounded(f.statement, f.evidenceIds));
    const recommendations = parsed.data.recommendations.filter((r) => grounded(`${r.action} ${r.rationale}`, r.evidenceIds));
    const dropped = parsed.data.findings.length - findings.length + parsed.data.recommendations.length - recommendations.length;
    if (findings.length === 0) return null;
    return this.finalize({ ...parsed.data, findings, recommendations }, evidence, [
      `${dropped} statement(s) were removed because they could not be verified against the cited evidence.`,
    ]);
  }

  private finalize(a: SubmittedAnalysis, evidence: EvidenceRegistry, extraLimitations: string[]): IntelligenceAnswer {
    const citedIds = [...new Set([...a.findings.flatMap((f) => f.evidenceIds), ...a.recommendations.flatMap((r) => r.evidenceIds)])];
    const cited = citedIds.map((id) => evidence.get(id)).filter((e): e is EvidenceItem => e !== undefined);
    let { confidence, rationale } = answerConfidence(cited);
    if (extraLimitations.length) {
      confidence = "low";
      rationale = `${rationale} Lowered to low because some statements failed verification.`;
    }
    return {
      summary: a.summary,
      findings: a.findings,
      recommendations: a.recommendations,
      evidence: cited,
      confidence,
      confidenceRationale: rationale,
      limitations: [...a.limitations, ...extraLimitations],
    };
  }
}

function toDto(r: {
  id: string;
  question: string;
  status: "SUCCEEDED" | "FAILED";
  answer: Prisma.JsonValue | null;
  errorCode: string | null;
  model: string;
  promptId: string;
  promptVersion: number;
  toolCalls: Prisma.JsonValue;
  latencyMs: number;
  createdAt: Date;
}): IntelligenceQueryDto {
  const calls = Array.isArray(r.toolCalls) ? r.toolCalls : [];
  return {
    id: r.id,
    question: r.question,
    status: r.status,
    answer: parseAnswer(r.answer),
    errorCode: r.errorCode,
    model: r.model,
    promptVersion: `${r.promptId}@v${r.promptVersion}`,
    toolCalls: calls.flatMap((c) =>
      c && typeof c === "object" && !Array.isArray(c) && typeof c["name"] === "string"
        ? [{ name: c["name"], input: c["input"] ?? null, evidenceIds: Array.isArray(c["evidenceIds"]) ? c["evidenceIds"].filter((x): x is string => typeof x === "string") : [] }]
        : [],
    ),
    latencyMs: r.latencyMs,
    createdAt: r.createdAt.toISOString(),
  };
}

/** Stored answers are re-validated on read; a row that no longer matches the contract is reported as absent. */
function parseAnswer(value: Prisma.JsonValue | null): IntelligenceAnswer | null {
  if (value === null) return null;
  const parsed = intelligenceAnswerSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
