import { championName, isKnownChampion } from "@nexus/draft-engine";

/** Formats a metric value by its unit. Never invents a value: null renders as an em dash. */
export function formatMetric(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  switch (unit) {
    case "ratio":
      return `${(value * 100).toFixed(value >= 0.995 || value === 0 ? 0 : 1)}%`;
    case "ratio_delta":
      return `${value > 0 ? "+" : ""}${(value * 100).toFixed(1)} pp`;
    case "gold":
      return `${value > 0 ? "+" : ""}${Math.round(value).toLocaleString("en-US")}`;
    case "seconds":
      return formatDuration(value);
    case "per_minute":
    case "number":
      return value.toFixed(2);
    case "count":
      return Number.isInteger(value) ? value.toLocaleString("en-US") : value.toFixed(2);
    default:
      return Number.isInteger(value) ? value.toLocaleString("en-US") : value.toFixed(2);
  }
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function formatDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}) });
}

export function pct(n: number, d: number): string {
  return d === 0 ? "—" : `${Math.round((n / d) * 100)}%`;
}

/** Display name for champion strings coming either as engine slugs or provider display names. */
export function champ(idOrName: string): string {
  return isKnownChampion(idOrName) ? championName(idOrName) : idOrName;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 3)
    .toUpperCase();
}
