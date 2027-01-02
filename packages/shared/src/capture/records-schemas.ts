import { z } from "zod";
import { MAX_REQUESTS, MAX_ERRORS, MAX_STEPS } from "../limits";
export { MAX_REQUESTS, MAX_ERRORS, MAX_STEPS };
import { elementIdSchema } from "./element-id";

const time = z.iso.datetime();

export const requestRecordSchema = z.strictObject({
  method: z.string().min(1).max(16),
  url: z.string().max(2048),
  status: z.number().int().min(0).max(999).nullable(),
  ms: z.number().nonnegative().nullable(),
  bytes: z.number().int().nonnegative().nullable(),
  at: time,
});
export type RequestRecord = z.infer<typeof requestRecordSchema>;

export const errorRecordSchema = z.strictObject({
  kind: z.enum(["error", "rejection", "console"]),
  message: z.string().max(2000),
  source: z.string().max(2048).nullable(),
  at: time,
});
export type ErrorRecord = z.infer<typeof errorRecordSchema>;

export const stepRecordSchema = z.strictObject({
  kind: z.enum(["click", "key"]),
  pp_id: elementIdSchema,
  index: z.number().int().nonnegative(),
  name: z.string().max(200),
  key: z.string().max(40).nullable(),
  path: z.string().max(2048),
  wrote: z.boolean(),
  at: time,
});
export type StepRecord = z.infer<typeof stepRecordSchema>;
