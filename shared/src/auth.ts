import { z } from 'zod';

// GET /me and PATCH /me response: the current user plus the derived `onboarded`
// flag (mirrors src/users/dto/me-response.dto.ts).
export const MeResponseSchema = z.object({
  id: z.string(),
  email: z.string(),
  timezone: z.string(),
  xpTotal: z.number(),
  onboarded: z.boolean(),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

// POST /auth/magic-link response — always { sent: true }; never reveals whether
// the user exists (mirrors src/auth/dto/auth-response.dto.ts).
export const MagicLinkResponseSchema = z.object({ sent: z.boolean() });
export type MagicLinkResponse = z.infer<typeof MagicLinkResponseSchema>;

// POST /auth/logout response — { success: true }.
export const LogoutResponseSchema = z.object({ success: z.boolean() });
export type LogoutResponse = z.infer<typeof LogoutResponseSchema>;
