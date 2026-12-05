export const IMPORT_MAX_BYTES = 15 * 1024 * 1024;

export type FileCheck = { ok: true; format: "json" | "csv" } | { ok: false; message: string };

/** Client-side pre-check mirroring the API's rules (the API re-validates everything). */
export function validateImportFile(file: { name: string; size: number }): FileCheck {
  const lower = file.name.toLowerCase();
  const format = lower.endsWith(".json") ? "json" : lower.endsWith(".csv") ? "csv" : null;
  if (!format) return { ok: false, message: "Only .json (nexus.match-dataset/v1) and .csv (nexus.match-rows/v1) files are supported." };
  if (file.size === 0) return { ok: false, message: "The file is empty." };
  if (file.size > IMPORT_MAX_BYTES) return { ok: false, message: `The file is ${formatBytes(file.size)}; the limit is ${formatBytes(IMPORT_MAX_BYTES)}.` };
  return { ok: true, format };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const ACTIVE_IMPORT_STATUSES = new Set(["PENDING", "PROCESSING"]);

export function isActiveImport(status: string): boolean {
  return ACTIVE_IMPORT_STATUSES.has(status);
}
