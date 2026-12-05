import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .max(320)
  .pipe(z.email())
  .transform((v) => v.toLowerCase());

/** NIST 800-63B aligned: length over composition rules; upper bound protects the hasher. */
export const passwordSchema = z.string().min(12, "at least 12 characters").max(256);

export const registerRequestSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: z.string().trim().min(1).max(120),
  organizationName: z.string().trim().min(2).max(120),
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(256),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

/** Body is optional: browsers send the refresh token as an HttpOnly cookie. */
export const refreshRequestSchema = z.object({ refreshToken: z.string().min(32).max(256).optional() });
export type RefreshRequest = z.infer<typeof refreshRequestSchema>;

export const userSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  displayName: z.string(),
  createdAt: z.iso.datetime(),
});
export type UserDto = z.infer<typeof userSchema>;

/**
 * Tokens are only present when the client sent `x-nexus-token-transport: body`.
 * Browser clients receive them as HttpOnly cookies instead.
 */
export const sessionResponseSchema = z.object({
  user: userSchema,
  accessTokenExpiresAt: z.iso.datetime(),
  refreshTokenExpiresAt: z.iso.datetime(),
  accessToken: z.string().optional(),
  refreshToken: z.string().optional(),
});
export type SessionResponse = z.infer<typeof sessionResponseSchema>;
