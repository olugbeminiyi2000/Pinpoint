import { z } from "zod";
import { projectKeySchema } from "./project-key";

export const projectSettingsSchema = z.strictObject({
  key: projectKeySchema,
  name: z.string().min(1).max(200),
  comment_max_chars: z.number().int().positive(),
  comments_left_today: z.number().int().nonnegative().nullable(),
  shared_folders: z.array(z.string().min(1)),
});
export type ProjectSettings = z.infer<typeof projectSettingsSchema>;

