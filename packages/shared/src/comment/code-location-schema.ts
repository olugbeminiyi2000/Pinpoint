// Where in the source a picked element comes from (design.md 4.4, 4.5, 7.1), worked out by the
// server when the comment arrives, so a brief never needs the manifest again (design.md 10).
import { z } from "zod";
import { elementIdSchema } from "../capture/element-id";

export const locationSchema = z.strictObject({
  id: elementIdSchema,
  file: z.string().min(1),
  line: z.number().int().positive(),
  col: z.number().int().nonnegative(),
  tag: z.string().min(1).nullable(), // "span", "Card"; null when the id alone does not say
  component: z.string().min(1).nullable(), // the component the tag sits in, when known
  shared: z.boolean(), // the file is in one of the project's shared folders (4.5)
});
export type Location = z.infer<typeof locationSchema>;

// How the ids were turned into places:
// - "readable": local development mode, where each id is its own file:line:column (design.md 15);
// - "manifest": a stamped build, through the manifest of its commit;
// - "none": the ids could not be turned into places yet (no manifest for that build).
export const locationSourceSchema = z.enum(["readable", "manifest", "none"]);

export const codeLocationSchema = z.strictObject({
  source: locationSourceSchema,
  drawn_at: locationSchema.nullable(),
  used_at: z.array(locationSchema), // innermost first
  leading: locationSchema.nullable(), // the place the brief starts from (4.5)
  fiber_found: z.boolean(),
});
export type CodeLocation = z.infer<typeof codeLocationSchema>;
