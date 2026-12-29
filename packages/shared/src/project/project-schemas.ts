// What the widget needs to know about its project (design.md 9.2, GET /projects/:key).
import { z } from "zod";
import { projectKeySchema } from "./project-key";

export const projectSettingsSchema = z.strictObject({
  key: projectKeySchema,
  name: z.string().min(1).max(200),
  comment_max_chars: z.number().int().positive(), // the project's own limit on a comment's text (9.5)
  // How many more comments the one asking may send today (9.5); null: the project sets no limit.
  comments_left_today: z.number().int().nonnegative().nullable(),
  shared_folders: z.array(z.string().min(1)), // 4.5
});
export type ProjectSettings = z.infer<typeof projectSettingsSchema>;

