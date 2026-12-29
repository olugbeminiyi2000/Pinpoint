// What a developer or an agent sends to work on a comment (design.md 9.2, 12.2, 14.3): a reply,
// a change of status, or the commit that fixed it.
import { z } from "zod";
import { COMMENT_TEXT_CEILING, EXTRA_IMAGE_MAX_BYTES, EXTRA_IMAGE_MAX_SIDE, LINK_LABEL_MAX, LINK_MAX_CHARS } from "../limits";
import { commitSchema } from "../manifest/manifest-schemas";
export { DEFAULT_EXTRAS_MOST, EXTRAS_CEILING, EXTRA_IMAGE_MAX_BYTES, EXTRA_IMAGE_MAX_SIDE, LINK_LABEL_MAX, LINK_MAX_CHARS } from "../limits";

const words = (what: string) => z.string().trim().min(1, `write ${what}`).max(COMMENT_TEXT_CEILING);

// POST /api/comments/:number/replies
export const replySchema = z.strictObject({ text: words("the reply") });
export type Reply = z.infer<typeof replySchema>;

// POST /api/comments/:number/status. Each change says what it needs:
// - claim: "I am working on it"; unclaim: let it go again (only whoever claimed it);
// - answer: a question's answer, which closes it once the asker accepts;
// - wont_do: not going to be done, with the reason the asker will read;
// - accept: checked and agreed, which closes it (12.1, D-153);
// - reopen: checked and not right, or a decision not agreed with, saying what is still wrong.
export const statusChangeSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("claim") }),
  z.strictObject({ action: z.literal("unclaim") }),
  z.strictObject({ action: z.literal("answer"), text: words("the answer") }),
  z.strictObject({ action: z.literal("wont_do"), text: words("why it will not be done") }),
  z.strictObject({ action: z.literal("accept") }),
  z.strictObject({ action: z.literal("reopen"), text: words("what is still not right") }),
]);
export type StatusChange = z.infer<typeof statusChangeSchema>;

// POST /api/comments/:number/pass (D-108, D-155): the person on the project it goes to, and a note for them.
export const passSchema = z.strictObject({ to: z.uuid("choose who it goes to"), note: words("a note for them") });
export type Pass = z.infer<typeof passSchema>;

// POST /api/comments/:number/links (D-108, D-156): a link added to the comment, only http or https,
// and the words to show for it, when given. The server never opens it.
export const newLinkSchema = z.strictObject({
  url: z.url({ protocol: /^https?$/, error: "give a full address that starts with http:// or https://" }).max(LINK_MAX_CHARS),
  label: z.string().trim().max(LINK_LABEL_MAX).nullable().transform((l) => (l ? l : null)),
});
export type NewLink = z.input<typeof newLinkSchema>;

// POST /api/comments/:number/images (D-156): an image to add, already shrunk to WebP in the
// browser. The answer is an address to PUT its bytes to, as for pictures.
export const newExtraImageSchema = z.strictObject({
  width: z.number().int().positive().max(EXTRA_IMAGE_MAX_SIDE),
  height: z.number().int().positive().max(EXTRA_IMAGE_MAX_SIDE),
  bytes: z.number().int().positive().max(EXTRA_IMAGE_MAX_BYTES),
  content_type: z.literal("image/webp"),
});
export type NewExtraImage = z.infer<typeof newExtraImageSchema>;

// POST /api/comments/:number/fix: a short note in plain English for the reviewer, and the commit
// that fixed it, in full, when there is one (D-164). Without one the fix never turns live by itself
// at a deploy: the reviewer checks it and accepts it.
export const fixSchema = z.strictObject({ commit: z.optional(commitSchema), note: words("what was changed") });
export type Fix = z.infer<typeof fixSchema>;

// POST /api/projects/:key/commits (12.4, D-113): commits whose messages may name comments, sent by
// the git hook after each commit (one) or by CI's deploy report (many). The server reads each
// message with readCommitWords and answers what it did for every number it found.
export const commitReportSchema = z.strictObject({
  commits: z
    .array(z.strictObject({ commit: commitSchema, message: z.string().trim().min(1, "send the commit's message").max(10_000) }))
    .min(1, "send at least one commit")
    .max(100, "send at most 100 commits at a time"),
});
export type CommitReport = z.infer<typeof commitReportSchema>;
// - fixed: linked as its fix (claimed first when it was open);
// - mentioned: added to its thread as "mentioned in commit", nothing else changed;
// - already: this commit was linked or mentioned on it before, so nothing changed;
// - not_found: no comment with that number on this project.
export const commitLinkSchema = z.strictObject({
  commit: commitSchema,
  number: z.string(),
  outcome: z.enum(["fixed", "mentioned", "already", "not_found"]),
  words: z.string(), // what happened, in plain English, for the hook to print
});
export type CommitLink = z.infer<typeof commitLinkSchema>;
export const commitLinksSchema = z.strictObject({ links: z.array(commitLinkSchema) });

// The reminder after a commit (D-123): the git hook sends the files the commit changed, and the
// server answers the comments still waiting for a fix (open, in progress or reopened) whose own
// place points into one of them: where the brief starts, or where the part was drawn. A shared
// page frame that every comment passes through is not counted, or every commit would remind.
export const WAITING_FILES_MAX = 500;
export const WAITING_SHOWN_MAX = 20;
// POST /api/projects/:key/waiting-comments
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
// The first WAITING_SHOWN_MAX, oldest first, and how many there are in all.
export const waitingAnswerSchema = z.strictObject({ comments: z.array(waitingForFixSchema), total: z.number().int().nonnegative() });
export type WaitingAnswer = z.infer<typeof waitingAnswerSchema>;

// Deploys (design.md 12.3, M3 step 8). CI, with a CI key (`report`), first asks where an
// environment stands: the commit live there now, and the fix commits of comments made there that
// are fixed and waiting to go live, so it can check which of them the new commit holds.
// Only deployed environments have deploys: `local` is a developer's own computer.
export const deployedEnvironmentSchema = z.enum(["demo", "production"]);
export type DeployedEnvironment = z.infer<typeof deployedEnvironmentSchema>;
// GET /api/projects/:key/environments/:env
export const environmentStateSchema = z.strictObject({
  environment: deployedEnvironmentSchema,
  live_commit: commitSchema.nullable(), // null: never deployed
  live_since: z.iso.datetime().nullable(),
  waiting_fixes: z.array(commitSchema).max(1000),
});
export type EnvironmentState = z.infer<typeof environmentStateSchema>;
// POST /api/projects/:key/environments/:env/deploys: the commit now live, the one before it, the
// commits that went out with it (git log previous..commit, newest first) with their messages, and
// which waiting fix commits it holds (git merge-base --is-ancestor). Fixed comments made on this
// environment whose fix commit went out become live; `Fixes` in a message that went out links the
// fix (D-118): the code is shipped, so the fix counts.
export const deployReportSchema = z.strictObject({
  commit: commitSchema,
  previous: commitSchema.nullable(),
  commits: z
    .array(z.strictObject({ commit: commitSchema, message: z.string().max(10_000) }))
    .max(1000, "send at most 1000 commits in one deploy"),
  contains: z.array(commitSchema).max(1000),
});
export type DeployReport = z.infer<typeof deployReportSchema>;
// What the deploy did: what each number named in a message came to, and the comments now live.
export const deployAnswerSchema = z.strictObject({
  environment: deployedEnvironmentSchema,
  commit: commitSchema,
  links: z.array(commitLinkSchema),
  live: z.array(z.string()),
});
export type DeployAnswer = z.infer<typeof deployAnswerSchema>;
