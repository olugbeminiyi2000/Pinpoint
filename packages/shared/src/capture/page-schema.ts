import { z } from "zod";
import { MAX_CONTEXT_KEYS } from "../limits";
export { MAX_CONTEXT_KEYS };

export const viewportSchema = z.strictObject({
  width: z.number().int().positive().max(100_000),
  height: z.number().int().positive().max(100_000),
  dpr: z.number().positive().max(16),
  visible: z
    .strictObject({
      x: z.number().min(0).max(100_000),
      y: z.number().min(0).max(100_000),
      width: z.number().positive().max(100_000),
      height: z.number().positive().max(100_000),
    })
    .optional(),
});
export type Viewport = z.infer<typeof viewportSchema>;

export const pageSchema = z.strictObject({
  url: z.url().max(4096),
  title: z.string().max(500),
  viewport: viewportSchema,
  browser: z.string().max(500),
});
export type PageInfo = z.infer<typeof pageSchema>;

export const appContextSchema = z
  .record(z.string().min(1).max(40), z.union([z.string().max(200), z.number().finite(), z.boolean(), z.null()]))
  .refine((value) => Object.keys(value).length <= MAX_CONTEXT_KEYS, `at most ${MAX_CONTEXT_KEYS} values`);
export type AppContext = z.infer<typeof appContextSchema>;
