import { Prisma } from "@nexus/database";
import type { JsonObject } from "../../persistence/records";

/**
 * True for a unique-constraint violation. With driver adapters the constraint details live in
 * different meta fields across Prisma versions, so `mentions` is matched against the serialised meta.
 */
export function isUniqueViolation(err: unknown, mentions?: string): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") return false;
  if (!mentions) return true;
  // Match only the violated constraint/columns. The error message can echo the query's arguments
  // (e.g. an `email` field in a nested create), so it must not be searched.
  return uniqueViolationTargets(err.meta).some((t) => t.includes(mentions));
}

function uniqueViolationTargets(meta: unknown): string[] {
  const out: string[] = [];
  const m = (meta ?? {}) as { target?: unknown; driverAdapterError?: { cause?: { constraint?: { index?: unknown; fields?: unknown } } } };
  const add = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(add);
  };
  add(m.target);
  add(m.driverAdapterError?.cause?.constraint?.index);
  add(m.driverAdapterError?.cause?.constraint?.fields);
  return out;
}

export function isRecordNotFound(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025";
}

/** Prisma's Json input type does not accept `null`; this converts our nullable metadata. */
export function jsonOrDbNull(value: JsonObject | null | undefined): JsonObject | typeof Prisma.DbNull {
  return value == null ? Prisma.DbNull : value;
}
