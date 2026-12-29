// What a review build tells its own pages about itself (design.md 15, 7.1): which project, how it
// was stamped, where it runs and which commit it is. withPinpoint writes it into the app at build
// time (as PINPOINT_BUILD_INFO), and the loader hands it to every comment.
import { z } from "zod";
import { BUILD_INFO_ENV } from "../limits";
export { BUILD_INFO_ENV };
import { environmentNameSchema } from "../comment/comment-schemas";
import { commitSchema } from "../manifest/manifest-schemas";
import { projectKeySchema } from "../project/project-key";

export const buildInfoSchema = z.strictObject({
  project: projectKeySchema,
  mode: z.enum(["build", "dev"]), // stamped ids, or readable ones (local development mode)
  environment: environmentNameSchema,
  commit: commitSchema.nullable(),
  changed: z.boolean(), // the working copy had changes not in `commit` when the app was built or started
});
export type BuildInfo = z.infer<typeof buildInfoSchema>;

