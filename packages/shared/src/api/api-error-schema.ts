// Every refused request answers with this. `message` is plain English, for a person.
// Written with zod's small edition (zod/mini) so the inbox app can check it without carrying all of
// zod (D-093); the server and the CLI read it the same way.
import * as z from "zod/mini";

export const apiErrorSchema = z.strictObject({
  error: z.strictObject({
    code: z.string().check(z.minLength(1)), // stable, for code: "not_found", "invalid", ...
    message: z.string().check(z.minLength(1)),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
