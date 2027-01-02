import * as z from "zod/mini";

export const apiErrorSchema = z.strictObject({
  error: z.strictObject({
    code: z.string().check(z.minLength(1)),
    message: z.string().check(z.minLength(1)),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
