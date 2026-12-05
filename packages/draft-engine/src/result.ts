export const DRAFT_ERROR_CODES = [
  "UNKNOWN_CHAMPION",
  "CHAMPION_ALREADY_PICKED",
  "CHAMPION_ALREADY_BANNED",
  "FEARLESS_LOCKED",
  "NO_GAME_IN_PROGRESS",
  "GAME_ALREADY_IN_PROGRESS",
  "DRAFT_COMPLETE",
  "DRAFT_NOT_COMPLETE",
  "SERIES_DECIDED",
  "NOTHING_TO_UNDO",
  "INVALID_ROLE_ASSIGNMENT",
  "INVALID_FORMAT",
] as const;
export type DraftErrorCode = (typeof DRAFT_ERROR_CODES)[number];

export interface DraftError {
  readonly code: DraftErrorCode;
  readonly message: string;
  readonly championId?: string;
}

export type Result<T, E = DraftError> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err(code: DraftErrorCode, message: string, championId?: string): Result<never> {
  return { ok: false, error: championId === undefined ? { code, message } : { code, message, championId } };
}
