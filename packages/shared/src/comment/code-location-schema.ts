import { z } from "zod";
import { elementIdSchema } from "../capture/element-id";

export const locationSchema = z.strictObject({
  id: elementIdSchema,
  file: z.string().min(1),
  line: z.number().int().positive(),
  col: z.number().int().nonnegative(),
  tag: z.string().min(1).nullable(),
  component: z.string().min(1).nullable(),
  shared: z.boolean(),
});
export type Location = z.infer<typeof locationSchema>;

export const locationSourceSchema = z.enum(["readable", "manifest", "none"]);

export const codeLocationSchema = z.strictObject({
  source: locationSourceSchema,
  drawn_at: locationSchema.nullable(),
  used_at: z.array(locationSchema),
  leading: locationSchema.nullable(),
  fiber_found: z.boolean(),
});
export type CodeLocation = z.infer<typeof codeLocationSchema>;
