import { Prisma } from "@nexus/database";
import type { JsonObject } from "../../persistence/records";

/**
 * True for a unique-constraint violation. With driver adapters the constraint details live in
 * different meta fields across Prisma versions, so `mentions` is matched against the serialised meta.
 */
export function isUniqueViolation(err: unknown, mentions?: string): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") return false;
  if (!mentions) return true;
  return JSON.stringify(err.meta ?? {}).includes(mentions) || err.message.includes(mentions);
}

export function isRecordNotFound(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025";
}

/** Prisma's Json input type does not accept `null`; this converts our nullable metadata. */
export function jsonOrDbNull(value: JsonObject | null | undefined): JsonObject | typeof Prisma.DbNull {
  return value == null ? Prisma.DbNull : value;
}
