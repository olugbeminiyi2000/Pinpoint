import { z } from "zod";
import { COMMENT_TEXT_CEILING, EXTRA_IMAGE_MAX_BYTES, EXTRA_IMAGE_MAX_SIDE, LINK_LABEL_MAX, LINK_MAX_CHARS } from "../limits";
import { commitSchema } from "../manifest/manifest-schemas";
export { DEFAULT_EXTRAS_MOST, EXTRAS_CEILING, EXTRA_IMAGE_MAX_BYTES, EXTRA_IMAGE_MAX_SIDE, LINK_LABEL_MAX, LINK_MAX_CHARS } from "../limits";

const words = (what: string) => z.string().trim().min(1, `write ${what}`).max(COMMENT_TEXT_CEILING);

export const replySchema = z.strictObject({ text: words("the reply") });
export type Reply = z.infer<typeof replySchema>;

export const statusChangeSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("claim") }),
  z.strictObject({ action: z.literal("unclaim") }),
  z.strictObject({ action: z.literal("answer"), text: words("the answer") }),
  z.strictObject({ action: z.literal("wont_do"), text: words("why it will not be done") }),
  z.strictObject({ action: z.literal("accept") }),
  z.strictObject({ action: z.literal("reopen"), text: words("what is still not right") }),
]);
export type StatusChange = z.infer<typeof statusChangeSchema>;

export const passSchema = z.strictObject({ to: z.uuid("choose who it goes to"), note: words("a note for them") });
export type Pass = z.infer<typeof passSchema>;

export const newLinkSchema = z.strictObject({
  url: z.url({ protocol: /^https?$/, error: "give a full address that starts with http:// or https://" }).max(LINK_MAX_CHARS),
  label: z.string().trim().max(LINK_LABEL_MAX).nullable().transform((l) => (l ? l : null)),
});
export type NewLink = z.input<typeof newLinkSchema>;

export const newExtraImageSchema = z.strictObject({
  width: z.number().int().positive().max(EXTRA_IMAGE_MAX_SIDE),
  height: z.number().int().positive().max(EXTRA_IMAGE_MAX_SIDE),
  bytes: z.number().int().positive().max(EXTRA_IMAGE_MAX_BYTES),
  content_type: z.literal("image/webp"),
});
export type NewExtraImage = z.infer<typeof newExtraImageSchema>;

export const fixSchema = z.strictObject({ commit: z.optional(commitSchema), note: words("what was changed") });
export type Fix = z.infer<typeof fixSchema>;

export const commitReportSchema = z.strictObject({
  commits: z
    .array(z.strictObject({ commit: commitSchema, message: z.string().trim().min(1, "send the commit's message").max(10_000) }))
    .min(1, "send at least one commit")
    .max(100, "send at most 100 commits at a time"),
});
export type CommitReport = z.infer<typeof commitReportSchema>;
export const commitLinkSchema = z.strictObject({
  commit: commitSchema,
  number: z.string(),
  outcome: z.enum(["fixed", "mentioned", "already", "not_found"]),
  words: z.string(),
});
export type CommitLink = z.infer<typeof commitLinkSchema>;
export const commitLinksSchema = z.strictObject({ links: z.array(commitLinkSchema) });

export const WAITING_FILES_MAX = 500;
export const WAITING_SHOWN_MAX = 20;
export const waitingQuerySchema = z.strictObject({
  files: z.array(z.string().trim().min(1).max(500)).min(1, "send at least one file").max(WAITING_FILES_MAX, `send at most ${WAITING_FILES_MAX} files`),
});
export type WaitingQuery = z.infer<typeof waitingQuerySchema>;
export const waitingForFixSchema = z.strictObject({
  number: z.string(),
  status: z.enum(["open", "in_progress", "reopened"]),
  title: z.string().nullable(),
  plain_name: z.string().nullable(),
  file: z.string(),
});
export type WaitingForFix = z.infer<typeof waitingForFixSchema>;
export const waitingAnswerSchema = z.strictObject({ comments: z.array(waitingForFixSchema), total: z.number().int().nonnegative() });
export type WaitingAnswer = z.infer<typeof waitingAnswerSchema>;

export const deployedEnvironmentSchema = z.enum(["demo", "production"]);
export type DeployedEnvironment = z.infer<typeof deployedEnvironmentSchema>;
export const environmentStateSchema = z.strictObject({
  environment: deployedEnvironmentSchema,
  live_commit: commitSchema.nullable(),
  live_since: z.iso.datetime().nullable(),
  waiting_fixes: z.array(commitSchema).max(1000),
});
export type EnvironmentState = z.infer<typeof environmentStateSchema>;
export const deployReportSchema = z.strictObject({
  commit: commitSchema,
  previous: commitSchema.nullable(),
  commits: z
    .array(z.strictObject({ commit: commitSchema, message: z.string().max(10_000) }))
    .max(1000, "send at most 1000 commits in one deploy"),
  contains: z.array(commitSchema).max(1000),
});
export type DeployReport = z.infer<typeof deployReportSchema>;
export const deployAnswerSchema = z.strictObject({
  environment: deployedEnvironmentSchema,
  commit: commitSchema,
  links: z.array(commitLinkSchema),
  live: z.array(z.string()),
});
export type DeployAnswer = z.infer<typeof deployAnswerSchema>;
