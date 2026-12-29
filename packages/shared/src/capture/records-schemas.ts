// What the loader's ring buffers hold (design.md 5.3): the last requests, errors and steps before
// a comment. A ring buffer is a fixed-size list where the newest entry pushes out the oldest.
import { z } from "zod";
import { MAX_REQUESTS, MAX_ERRORS, MAX_STEPS } from "../limits";
export { MAX_REQUESTS, MAX_ERRORS, MAX_STEPS };
import { elementIdSchema } from "./element-id";

const time = z.iso.datetime();

// One fetch or XMLHttpRequest call. Never its body (rule 5, design.md 17).
export const requestRecordSchema = z.strictObject({
  method: z.string().min(1).max(16),
  url: z.string().max(2048),
  status: z.number().int().min(0).max(999).nullable(), // null: no answer (network failure, stopped)
  ms: z.number().nonnegative().nullable(), // time taken; null while still waiting
  bytes: z.number().int().nonnegative().nullable(), // the answer's declared size, when it gave one
  at: time,
});
export type RequestRecord = z.infer<typeof requestRecordSchema>;

export const errorRecordSchema = z.strictObject({
  kind: z.enum(["error", "rejection", "console"]),
  message: z.string().max(2000),
  source: z.string().max(2048).nullable(), // "https://.../chunk.js:12:40" when the browser gave one
  at: time,
});
export type ErrorRecord = z.infer<typeof errorRecordSchema>;

// A click or key press on a stamped element, for reopening dialogs later (8.4).
export const stepRecordSchema = z.strictObject({
  kind: z.enum(["click", "key"]),
  pp_id: elementIdSchema,
  index: z.number().int().nonnegative(), // which one among elements with the same id
  name: z.string().max(200), // the element's plain name (6.4)
  key: z.string().max(40).nullable(), // for a key press: which key
  path: z.string().max(2048), // the page's path and query when it happened
  // The step was followed by a request that is not a read (not GET or HEAD): a replay only lists
  // it, never presses it (rule 6).
  wrote: z.boolean(),
  at: time,
});
export type StepRecord = z.infer<typeof stepRecordSchema>;
