"use client";
import { FlaskConical, Loader2, UploadCloud } from "lucide-react";
import { type DragEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { describeApiError } from "@/components/settings/errors";
import { Button } from "@/components/ui/button";
import { useLoadDemo, useProviders, useUploadImport } from "@/lib/hooks/data";
import { cn } from "@/lib/utils";
import { IMPORT_MAX_BYTES, formatBytes, validateImportFile } from "./file-validation";

export function UploadPanel({ workspaceId, onOpenBatch }: { workspaceId: string; onOpenBatch: (id: string) => void }) {
  const upload = useUploadImport(workspaceId);
  const demo = useLoadDemo(workspaceId);
  const providers = useProviders(workspaceId);
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const demoProvider = providers.data?.find((p) => p.id === "nexus-demo");

  const queued = (batch: { id: string; fileName: string; duplicateOf?: string | null }) => {
    if (batch.duplicateOf) {
      toast.info("Already imported", {
        description: `${batch.fileName} has identical content to an earlier import; nothing was re-processed.`,
        action: { label: "View", onClick: () => onOpenBatch(batch.duplicateOf ?? batch.id) },
      });
    } else {
      toast.success("Import queued", { description: `${batch.fileName} is being validated and ingested.` });
    }
  };

  const send = (file: File) => {
    const check = validateImportFile(file);
    if (!check.ok) {
      setError(check.message);
      return;
    }
    setError(null);
    upload.mutate(file, { onSuccess: queued, onError: (e) => setError(describeApiError(e, "Upload failed.")) });
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files.item(0);
    if (file) send(file);
  };

  return (
    <div className="grid gap-3 lg:grid-cols-[2fr_1fr]">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center transition-colors",
          dragging ? "border-primary bg-primary/5" : "border-border bg-card/40",
        )}
      >
        <div className="flex size-10 items-center justify-center rounded-full border border-border bg-card text-primary">
          {upload.isPending ? <Loader2 className="size-5 animate-spin" /> : <UploadCloud className="size-5" />}
        </div>
        <div className="text-sm font-medium">Drop a match file here</div>
        <div className="text-xs text-muted-foreground">JSON (nexus.match-dataset/v1) or CSV (nexus.match-rows/v1) · up to {formatBytes(IMPORT_MAX_BYTES)}</div>
        <input
          ref={input}
          type="file"
          accept=".json,.csv,application/json,text/csv"
          className="sr-only"
          aria-label="Choose a match data file"
          data-testid="import-file-input"
          onChange={(e) => {
            const file = e.target.files?.item(0);
            if (file) send(file);
            e.target.value = "";
          }}
        />
        <Button variant="secondary" size="sm" onClick={() => input.current?.click()} disabled={upload.isPending}>
          {upload.isPending ? "Uploading…" : "Choose file"}
        </Button>
        {error ? (
          <p role="alert" className="max-w-md text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-warning/25 bg-warning/[0.03] p-5">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium">
            <FlaskConical className="size-4 text-warning" /> Demo dataset
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            142 synthetic games in Fearless series between eight fictional teams. Every team, player and match it creates is flagged as demo data
            throughout the app.
          </p>
          {demoProvider && demoProvider.status !== "AVAILABLE" ? <p className="mt-2 text-xs text-warning">{demoProvider.reason}</p> : null}
        </div>
        <Button
          variant="outline"
          disabled={demoProvider?.status !== "AVAILABLE" || demo.isPending}
          onClick={() => demo.mutate(undefined, { onSuccess: queued, onError: (e) => toast.error(describeApiError(e, "Could not load the demo dataset.")) })}
        >
          {demo.isPending ? <Loader2 className="animate-spin" /> : <FlaskConical />} Load demo dataset
        </Button>
      </div>
    </div>
  );
}
