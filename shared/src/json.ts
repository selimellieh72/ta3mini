import { z } from 'zod';

// A JSON value as it appears ON THE WIRE — after JSON serialization there are no
// `undefined`s and no Dates left. Used for opaque JSON fields such as a chat
// message's `actionData` (see chat.ts and README wire notes).
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(jsonValueSchema),
  ]),
);
