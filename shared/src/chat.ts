import { z } from 'zod';
import { jsonValueSchema } from './json';

// POST /chat/messages request: the user's chat text (1..500 chars).
export const ChatMessageRequestSchema = z.object({
  text: z.string().min(1).max(500),
});
export type ChatMessageRequest = z.infer<typeof ChatMessageRequestSchema>;

// A meal / option payload inside an action (macros in grams; kcal 1..5000).
// Mirrors the meal schema in src/chat/action-protocol.ts.
export const ChatActionMealSchema = z.object({
  name: z.string().min(1),
  kcal: z.number().int().min(1).max(5000),
  protein_g: z.number().min(0),
  carb_g: z.number().min(0),
  fat_g: z.number().min(0),
});
export type ChatActionMeal = z.infer<typeof ChatActionMealSchema>;

// The four resolved actions returned to the client, discriminated on `action` —
// a 1:1 mirror of src/chat/action-protocol.ts (the true POST /chat/messages
// `action` payload).
export const LogMealActionSchema = z.object({
  action: z.literal('log_meal'),
  assistant_text: z.string(),
  meal: ChatActionMealSchema,
});
export const ClarifyActionSchema = z.object({
  action: z.literal('clarify'),
  assistant_text: z.string(),
  question: z.string(),
  fallback_meal: ChatActionMealSchema,
});
export const SuggestOptionsActionSchema = z.object({
  action: z.literal('suggest_options'),
  assistant_text: z.string(),
  options: z.array(ChatActionMealSchema).min(1).max(3),
});
export const OffTopicActionSchema = z.object({
  action: z.literal('off_topic'),
  assistant_text: z.string(),
});
export const ChatActionSchema = z.discriminatedUnion('action', [
  LogMealActionSchema,
  ClarifyActionSchema,
  SuggestOptionsActionSchema,
  OffTopicActionSchema,
]);
export type ChatAction = z.infer<typeof ChatActionSchema>;

export const ChatRoleSchema = z.enum(['USER', 'ASSISTANT']);
export type ChatRole = z.infer<typeof ChatRoleSchema>;

export const ChatActionTypeSchema = z.enum(['LOG_MEAL', 'CLARIFY', 'SUGGEST_OPTIONS', 'OFF_TOPIC']);
export type ChatActionType = z.infer<typeof ChatActionTypeSchema>;

// A persisted thread message on the wire (GET /chat/thread + the POST response
// thread). `createdAt` is an ISO string and `actionData` is opaque JSON on the
// wire — see the README wire notes.
export const ChatThreadMessageSchema = z.object({
  role: ChatRoleSchema,
  content: z.string(),
  actionType: ChatActionTypeSchema.nullable(),
  actionData: jsonValueSchema,
  createdAt: z.string(),
});
export type ChatThreadMessage = z.infer<typeof ChatThreadMessageSchema>;

// POST /chat/messages response: the action proposal + today's thread (last ≤10).
export const ChatMessageResponseSchema = z.object({
  action: ChatActionSchema,
  thread: z.array(ChatThreadMessageSchema),
});
export type ChatMessageResponse = z.infer<typeof ChatMessageResponseSchema>;

// GET /chat/thread response: today's thread (last ≤10).
export const ChatThreadResponseSchema = z.object({
  thread: z.array(ChatThreadMessageSchema),
});
export type ChatThreadResponse = z.infer<typeof ChatThreadResponseSchema>;
