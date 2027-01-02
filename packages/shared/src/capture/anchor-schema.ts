import { z } from "zod";
import { OWNER_NAME_MAX, OWNERS_MAX, WORDS_CONTEXT } from "../limits";
export { WORDS_CONTEXT };
import { elementIdSchema } from "./element-id";

export const rectSchema = z.strictObject({
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().finite().nonnegative(),
  h: z.number().finite().nonnegative(),
});
export type Rect = z.infer<typeof rectSchema>;

export const pointSchema = z.strictObject({ x: z.number().finite(), y: z.number().finite() });

export const wordsSchema = z.strictObject({
  exact: z.string().min(1).max(2000),
  prefix: z.string().max(WORDS_CONTEXT),
  suffix: z.string().max(WORDS_CONTEXT),
});
export type Words = z.infer<typeof wordsSchema>;

export const anchorSchema = z.strictObject({
  pp_id: elementIdSchema.nullable(),
  usage_chain: z.array(elementIdSchema).max(200),
  fiber_found: z.boolean(),
  index: z.number().int().nonnegative(),
  text: z.string().max(200).nullable(),
  role: z.string().max(40).nullable(),
  accessible_name: z.string().max(200).nullable(),
  css_path: z.string().max(2000),
  rect: rectSchema,
  scroll: pointSchema,
  words: wordsSchema.nullable(),
  area: rectSchema.nullable(),
  owners: z.array(z.string().min(1).max(OWNER_NAME_MAX)).max(OWNERS_MAX).optional(),
});
export type Anchor = z.infer<typeof anchorSchema>;
