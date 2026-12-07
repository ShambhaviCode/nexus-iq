/** Orders game versions numerically ("15.2" before "15.10"); non-numeric labels fall back to text order. */
export function comparePatch(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (Number.isNaN(x) || Number.isNaN(y)) return a.localeCompare(b);
    if (x !== y) return x - y;
  }
  return 0;
}

/** "15.2 – 16.17 · 24 patches" for long lists, the list itself for up to three. */
export function patchSummary(patches: readonly string[]): string {
  const sorted = [...new Set(patches)].sort(comparePatch);
  if (sorted.length <= 3) return sorted.join(", ");
  return `${sorted[0]} – ${sorted[sorted.length - 1]} · ${sorted.length} patches`;
}
