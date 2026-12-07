"use client";
import { useState } from "react";
import { FormatsCard } from "@/components/data/formats-card";
import { GridImportPanel } from "@/components/data/grid-import-panel";
import { ImportDetailDialog } from "@/components/data/import-detail-dialog";
import { ImportsTable } from "@/components/data/imports-table";
import { ProvidersPanel } from "@/components/data/providers-panel";
import { UploadPanel } from "@/components/data/upload-panel";
import { PageHeader, SectionTitle } from "@/components/page-header";
import { useCan, useCurrentWorkspace } from "@/components/workspace-context";

export default function DataPage() {
  const ws = useCurrentWorkspace();
  const canImport = useCan("ANALYST");
  const [openBatch, setOpenBatch] = useState<string | null>(null);
  return (
    <>
      <PageHeader
        eyebrow="Data"
        title="Match data"
        description="Every match is imported with provenance: which file it came from, a content hash for deduplication, and the data-quality issues found."
      />
      <SectionTitle>Sources</SectionTitle>
      <ProvidersPanel workspaceId={ws.id} />
      {canImport ? (
        <>
          <SectionTitle>Official data</SectionTitle>
          <GridImportPanel workspaceId={ws.id} onOpenBatch={setOpenBatch} />
          <SectionTitle>Import</SectionTitle>
          <UploadPanel workspaceId={ws.id} onOpenBatch={setOpenBatch} />
        </>
      ) : (
        <p className="mt-6 text-xs text-muted-foreground">Importing data requires the Analyst role or higher.</p>
      )}
      <SectionTitle>Import history</SectionTitle>
      <ImportsTable workspaceId={ws.id} onOpen={setOpenBatch} />
      <SectionTitle>Supported formats</SectionTitle>
      <FormatsCard />
      <ImportDetailDialog workspaceId={ws.id} importId={openBatch} onClose={() => setOpenBatch(null)} />
    </>
  );
}
