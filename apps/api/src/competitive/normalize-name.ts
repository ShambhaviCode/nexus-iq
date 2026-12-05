/** Identity key for names coming from different providers: trimmed, whitespace-collapsed, lower-cased (NFKC). */
export function normalizeName(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}
