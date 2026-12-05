"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { type AskIntelligenceRequest, type DraftScenarioDto, type TeamSummary, askIntelligenceRequestSchema } from "@nexus/shared";
import { Loader2, Sparkles } from "lucide-react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { suggestedQuestions } from "./coach-helpers";

const NONE = "__none";

function OptionalSelect({ id, label, value, onChange, options }: { id: string; label: string; value: string | undefined; onChange: (v: string | undefined) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? undefined : v)}>
        <SelectTrigger id={id} className="h-8 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>None</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function CoachComposer({ teams, scenarios, pending, onSubmit }: { teams: TeamSummary[]; scenarios: DraftScenarioDto[]; pending: boolean; onSubmit: (body: AskIntelligenceRequest) => void }) {
  const form = useForm<AskIntelligenceRequest>({ resolver: zodResolver(askIntelligenceRequestSchema), defaultValues: { question: "" } });
  const [teamId, opponentTeamId, draftScenarioId] = useWatch({ control: form.control, name: ["teamId", "opponentTeamId", "draftScenarioId"] });
  const nameOf = (id: string | undefined) => teams.find((t) => t.id === id)?.name;
  const suggestions = suggestedQuestions(nameOf(teamId), nameOf(opponentTeamId), !!draftScenarioId);
  const teamOptions = teams.map((t) => ({ value: t.id, label: t.name }));

  return (
    <form onSubmit={form.handleSubmit((v) => onSubmit(v))} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="question">Ask the coach</Label>
        <Textarea
          id="question"
          rows={3}
          placeholder="e.g. How does our next opponent play the first 15 minutes on red side?"
          aria-invalid={!!form.formState.errors.question}
          {...form.register("question")}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void form.handleSubmit((v) => onSubmit(v))();
          }}
        />
        {form.formState.errors.question ? <p className="text-xs text-destructive">{form.formState.errors.question.message}</p> : null}
      </div>
      <div className="flex flex-wrap gap-1.5" aria-label="Suggested questions">
        {suggestions.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => form.setValue("question", q, { shouldValidate: true })}
            className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {q}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Controller control={form.control} name="teamId" render={({ field }) => <OptionalSelect id="ctx-team" label="Focus team" value={field.value} onChange={field.onChange} options={teamOptions} />} />
        <Controller control={form.control} name="opponentTeamId" render={({ field }) => <OptionalSelect id="ctx-opponent" label="Opponent" value={field.value} onChange={field.onChange} options={teamOptions} />} />
        <Controller
          control={form.control}
          name="draftScenarioId"
          render={({ field }) => <OptionalSelect id="ctx-draft" label="Draft scenario" value={field.value} onChange={field.onChange} options={scenarios.map((s) => ({ value: s.id, label: s.name }))} />}
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] text-muted-foreground">Answers cite deterministic evidence only. Confidence is computed by the server, not the model. ⌘/Ctrl+Enter to send.</p>
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Sparkles />} Ask
        </Button>
      </div>
    </form>
  );
}
