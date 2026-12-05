import type { JsonObject, JsonValue } from "../persistence/records";

/** Converts an arbitrary value to plain JSON (drops undefined/functions/symbols, Dates → ISO strings). */
export function toJsonValue(value: unknown, depth = 0): JsonValue | undefined {
  if (depth > 20) return null;
  if (value === null) return null;
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((v) => toJsonValue(v, depth + 1) ?? null);
  if (typeof value === "object") {
    const out: JsonObject = {};
    for (const [k, v] of Object.entries(value)) {
      const j = toJsonValue(v, depth + 1);
      if (j !== undefined) out[k] = j;
    }
    return out;
  }
  return undefined;
}

/** For JSON columns that must hold an object or array (never a bare scalar/null). */
export function toJsonDocument(value: unknown): JsonObject | JsonValue[] {
  const j = toJsonValue(value);
  if (Array.isArray(j)) return j;
  if (j !== null && typeof j === "object") return j;
  return [];
}
