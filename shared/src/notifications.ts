import { z } from 'zod';

// PATCH /notifications/prefs request: a partial update — every field optional so
// a PATCH may touch just one; an omitted field is left as-is (US-14).
export const UpdateNotificationPrefsRequestSchema = z.object({
  reminderEnabled: z.boolean().optional(),
  reminderHours: z.array(z.number().int().min(0).max(23)).max(24).optional(),
  reminderCapPerDay: z.number().int().min(0).optional(),
  weeklyEnabled: z.boolean().optional(),
});
export type UpdateNotificationPrefsRequest = z.infer<typeof UpdateNotificationPrefsRequestSchema>;

// GET/PATCH /notifications/prefs response: current settings + derived
// `unsubscribed` flag (the raw HMAC token is never exposed).
export const NotificationPrefsResponseSchema = z.object({
  reminderEnabled: z.boolean(),
  reminderHours: z.array(z.number()),
  reminderCapPerDay: z.number(),
  weeklyEnabled: z.boolean(),
  unsubscribed: z.boolean(),
});
export type NotificationPrefsResponse = z.infer<typeof NotificationPrefsResponseSchema>;
