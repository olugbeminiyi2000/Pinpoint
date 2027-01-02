import { z } from "zod";
import { BUILD_INFO_ENV } from "../limits";
export { BUILD_INFO_ENV };
import { environmentNameSchema } from "../comment/comment-schemas";
import { commitSchema } from "../manifest/manifest-schemas";
import { projectKeySchema } from "../project/project-key";

export const buildInfoSchema = z.strictObject({
  project: projectKeySchema,
  mode: z.enum(["build", "dev"]),
  environment: environmentNameSchema,
  commit: commitSchema.nullable(),
  changed: z.boolean(),
});
export type BuildInfo = z.infer<typeof buildInfoSchema>;

