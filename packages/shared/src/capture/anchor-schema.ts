// Everything saved about an element so it can be found again later (design.md 7.2, 7.3, 8).
import { z } from "zod";
import { OWNER_NAME_MAX, OWNERS_MAX, WORDS_CONTEXT } from "../limits";
export { WORDS_CONTEXT };
import { elementIdSchema } from "./element-id";

// A box on the page, in CSS pixels. For the element: measured from the page's top-left corner,
// not the screen's, so scrolling does not change it.
export const rectSchema = z.strictObject({
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().finite().nonnegative(),
  h: z.number().finite().nonnegative(),
});
export type Rect = z.infer<typeof rectSchema>;

export const pointSchema = z.strictObject({ x: z.number().finite(), y: z.number().finite() });

// Words picked with the mouse, saved the way the W3C Web Annotation standard does (its "text
// quote selector"): the exact words and up to 32 characters before and after them, which tell
// two identical phrases on one page apart.
export const wordsSchema = z.strictObject({
  exact: z.string().min(1).max(2000),
  prefix: z.string().max(WORDS_CONTEXT),
  suffix: z.string().max(WORDS_CONTEXT),
});
export type Words = z.infer<typeof wordsSchema>;

export const anchorSchema = z.strictObject({
  pp_id: elementIdSchema, // "drawn at": data-pp of the element
  usage_chain: z.array(elementIdSchema).max(200), // the usage sites around it, innermost first (4.4)
  fiber_found: z.boolean(), // React's tree was read, so an empty chain means "no uses", not "cannot see"
  index: z.number().int().nonnegative(), // which one, in page order, among elements with the same id
  text: z.string().max(200).nullable(), // the element's visible text, cut short
  role: z.string().max(40).nullable(),
  accessible_name: z.string().max(200).nullable(),
  css_path: z.string().max(2000),
  rect: rectSchema,
  scroll: pointSchema, // where the page was scrolled to
  words: wordsSchema.nullable(), // picked words (6.3)
  area: rectSchema.nullable(), // a dragged box, measured from the element's top-left corner (6.3)
  // The components that made it, innermost first, from React's owner chain. Only a development
  // build keeps it (design.md 15); absent otherwise, and on comments made before it was read.
  owners: z.array(z.string().min(1).max(OWNER_NAME_MAX)).max(OWNERS_MAX).optional(),
});
export type Anchor = z.infer<typeof anchorSchema>;
