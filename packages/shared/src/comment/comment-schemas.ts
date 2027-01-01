// A comment: what the widget sends, and what the server gives back (design.md 6.5, 7.1, 10, 12).
import { z } from "zod";
import { COMMENT_TEXT_CEILING, COMMENT_TITLE_MAX, TAGGED_MOST } from "../limits";
export { COMMENT_TEXT_CEILING, COMMENT_TITLE_MAX };
import { anchorSchema } from "../capture/anchor-schema";
import { appContextSchema, pageSchema } from "../capture/page-schema";
import {
  MAX_ERRORS,
  MAX_REQUESTS,
  MAX_STEPS,
  errorRecordSchema,
  requestRecordSchema,
  stepRecordSchema,
} from "../capture/records-schemas";
import { commitSchema } from "../manifest/manifest-schemas";
import { projectKeySchema } from "../project/project-key";
import { codeLocationSchema } from "./code-location-schema";
import { pictureSchema } from "../picture/picture-schemas";
import { pageQuerySchema } from "../api/api-schemas";

export const commentKindSchema = z.enum(["change", "bug", "question", "note"]);
export type CommentKind = z.infer<typeof commentKindSchema>;

// The life of a comment (design.md 12.1). M1 only makes "open" comments.
export const commentStatusSchema = z.enum([
  "open",
  "in_progress",
  "fixed",
  "live",
  "accepted",
  "reopened",
  "answered",
  "wont_do",
]);
export type CommentStatus = z.infer<typeof commentStatusSchema>;

export const environmentNameSchema = z.enum(["local", "demo", "production"]);
export type EnvironmentName = z.infer<typeof environmentNameSchema>;

// "SAMPLE-12": the project key in capitals, then the comment's number in that project.
export const commentNumberSchema = z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,31}-[1-9][0-9]{0,9}$/, "a comment number looks like SAMPLE-12");

// What the widget sends to make a comment.
export const newCommentSchema = z.strictObject({
  // Made by the widget once per comment and sent again on every retry, so a retry after a lost
  // answer finds the comment already made instead of making a second one.
  client_id: z.uuid(),
  kind: commentKindSchema,
  // Optional (D-061): null when the reviewer gave none. The number stays the comment's name.
  title: z.string().trim().min(1).max(COMMENT_TITLE_MAX).nullable(),
  text: z.string().trim().min(1, "write what should change").max(COMMENT_TEXT_CEILING),
  environment: environmentNameSchema,
  commit: commitSchema.nullable(),
  changed: z.boolean(), // the build had changes not in `commit`
  page: pageSchema,
  app_context: appContextSchema,
  anchor: anchorSchema,
  plain_name: z.string().min(1).max(200), // what the label said (6.4)
  tag: z.string().min(1).max(100), // the picked element's own tag, lowercase ("button")
  requests: z.array(requestRecordSchema).max(MAX_REQUESTS),
  errors: z.array(errorRecordSchema).max(MAX_ERRORS),
  steps: z.array(stepRecordSchema).max(MAX_STEPS),
  // Tagging (D-169), on a team server: who it is for (passed on to them as it is made) and the
  // people named with @ in the text. Ids from the project's pass-to list; old widgets send neither.
  for_person: z.string().min(1).max(64).nullable().optional(),
  tagged: z.array(z.string().min(1).max(64)).max(TAGGED_MOST).optional(),
});
export type NewComment = z.infer<typeof newCommentSchema>;

export const personSchema = z.strictObject({ name: z.string().min(1).max(200) });

// One line of a comment's thread (design.md 10): never edited or deleted, read in time order.
// "status" carries the answer or the reason when the change needs one (12.2); "fix_linked"
// carries the commit and the fixer's short note; "commit_mentioned" a commit whose message names the
// comment without linking it as the fix, with the message's first line (12.4, D-113); "passed" the
// person it was passed on to, in `to`, with the note (D-108, D-155); "extra_added" a link (its address
// in `text`) or an image (`text` null) added to it (D-108, D-156); "tagged" a person named with @ in
// the comment as it was made, in `to` (D-169); "cleared" a developer clearing it for agents, or the
// comment being cleared as it was made by someone who may mark fixes (D-220).
export const threadEventTypeSchema = z.enum(["created", "reply", "status", "claimed", "fix_linked", "fix_live", "commit_mentioned", "passed", "extra_added", "tagged", "cleared"]);
export const threadEventSchema = z.strictObject({
  type: threadEventTypeSchema,
  by: personSchema.nullable(), // null when the server made it (fix_live)
  text: z.string().nullable(),
  from_status: commentStatusSchema.nullable(),
  to_status: commentStatusSchema.nullable(),
  commit: commitSchema.nullable(),
  to: personSchema.nullable(), // "passed": who it was passed on to
  at: z.iso.datetime(),
});
export type ThreadEvent = z.infer<typeof threadEventSchema>;

// A link or a small image added to a comment after it was made (D-108, D-156): never the comment's
// own pictures, which the widget takes. A link is only ever shown as a link; an image is seen through
// a short-lived address, as pictures are (GET /api/extras/:id).
export const extraSchema = z.strictObject({
  id: z.uuid(),
  kind: z.enum(["link", "image"]),
  url: z.string().nullable(), // a link's address
  label: z.string().nullable(), // the words shown for a link, when given
  width: z.number().int().positive().nullable(), // an image's size
  height: z.number().int().positive().nullable(),
  by: personSchema.nullable(),
  at: z.iso.datetime(),
});
export type Extra = z.infer<typeof extraSchema>;

export const commentSchema = z.strictObject({
  number: commentNumberSchema,
  project: projectKeySchema,
  kind: commentKindSchema,
  status: commentStatusSchema,
  title: z.string().nullable(),
  text: z.string(),
  author: personSchema,
  environment: environmentNameSchema,
  commit: commitSchema.nullable(),
  changed: z.boolean(),
  page: pageSchema,
  app_context: appContextSchema,
  anchor: anchorSchema,
  plain_name: z.string(),
  code_location: codeLocationSchema,
  requests: z.array(requestRecordSchema),
  errors: z.array(errorRecordSchema),
  steps: z.array(stepRecordSchema),
  pictures: z.array(pictureSchema),
  // Why there is no whole-screen picture, when the server knows (9.5): the project was out of space
  // when it was sent, or it was removed some days after the fix, as the project's settings say.
  screen_left_out: z.enum(["no_space", "removed"]).nullable(),
  claimed_by: personSchema.nullable(), // who is working on it (12.2)
  passed_to: personSchema.nullable(), // who it was last passed on to (D-108, D-155)
  extras: z.array(extraSchema), // links and images added to it, oldest first (D-156)
  fix_commit: commitSchema.nullable(), // the commit linked as its fix
  thread: z.array(threadEventSchema), // oldest first
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(), // the last reply or status change; `pinpoint pull` fetches only what changed since
});
export type Comment = z.infer<typeof commentSchema>;

// One line of a list of comments: enough to show and open it.
export const commentSummarySchema = commentSchema.pick({
  number: true,
  kind: true,
  status: true,
  title: true,
  text: true,
  author: true,
  environment: true,
  plain_name: true,
  created_at: true,
  updated_at: true,
}).extend({
  page_url: z.string(),
  page_group: z.string(), // the page's group (D-077, D-150): "/products/*", or a page name
  leading: codeLocationSchema.shape.leading,
  claimed_by: personSchema.nullable(),
  claimed_at: z.iso.datetime().nullable(), // when it was last claimed, while it is being worked on
  passed_to: personSchema.nullable(), // who it was last passed on to: they may move it on (D-177)
});
export type CommentSummary = z.infer<typeof commentSummarySchema>;

// One pin on the app's page (6.6, D-112, D-157): enough to find its element again (8.1), colour it by
// where it stands, and narrow the pins to the asker's own; the thread is read when the pin is opened.
export const pinSchema = commentSchema.pick({
  number: true,
  kind: true,
  status: true,
  title: true,
  text: true,
  author: true,
  commit: true,
  anchor: true,
  plain_name: true,
  claimed_by: true,
  passed_to: true,
  created_at: true,
}).extend({
  close_up: z.uuid().nullable(), // the close-up picture's id, shown for a pin that cannot be placed (8.3)
  // The asker's part in it, for the "mine" filter: made it, holds it, or it was last passed on to them.
  // `tagged`: named with @ in it as it was made (D-169).
  mine: z.strictObject({ made: z.boolean(), claimed: z.boolean(), passed: z.boolean(), tagged: z.boolean() }),
});
export type Pin = z.infer<typeof pinSchema>;
// GET /api/projects/:key/pins: the newest PINS_MOST comments made on one page of one place, of any
// status; `more` says there were more than that.
export const pinsSchema = z.strictObject({ items: z.array(pinSchema), more: z.boolean() });
export type Pins = z.infer<typeof pinsSchema>;
export const pinsQuerySchema = z.strictObject({
  env: environmentNameSchema,
  // The page's path, with or without its query: "/orders/7". Comments made on it with any query count.
  page: z.string().min(1).max(4096).startsWith("/"),
});

// A person's id, as the list's counts give it.
const personIdSchema = z.string().min(1).max(64).regex(/^[A-Za-z0-9-]+$/, "a person's id is letters, digits and -");

// A list filter that takes one value or several joined by commas: "open,in_progress".
function oneOrMore<T extends z.ZodType<unknown, string>>(item: T) {
  return z.string().min(1).max(200).transform((text) => text.split(",").map((part) => part.trim())).pipe(z.array(item).min(1));
}

// A page of a project's comments, from one environment or all (design.md 15: local comments are
// listed apart from the demo's), narrowed by the filters agents and the CLI use (D-079):
// - page: the page's path, "/products"; its addresses with any query count as that page;
// - file: a file, or a folder and everything in it, anywhere in the comment's code places.
export const commentListQuerySchema = pageQuerySchema.extend({
  environment: environmentNameSchema.optional(),
  status: oneOrMore(commentStatusSchema).optional(),
  kind: oneOrMore(commentKindSchema).optional(),
  page: z.string().min(1).max(500).regex(/^\/[^?#]*$/, "a page is a path starting with /, with no ? or #").optional(),
  file: z.string().trim().min(1).max(500).transform((file) => file.replace(/\/+$/, "")).pipe(z.string().min(1)).optional(),
  // Only the comments whoever asks has claimed (D-086).
  mine: z.literal("true").transform(() => true).optional(),
  // Only what waits on whoever asks (D-175, FOR_ME_RULE).
  for_me: z.literal("true").transform(() => true).optional(),
  // The inbox's filters (13.1, M4 step 1): who made it and who holds it, by their ids in the
  // list's counts; when it was made, from `since` up to `until` (left out: no end); its page's group.
  author: oneOrMore(personIdSchema).optional(),
  claimed: oneOrMore(personIdSchema).optional(),
  since: z.iso.datetime({ offset: true }).optional(),
  until: z.iso.datetime({ offset: true }).optional(),
  group: z.string().min(1).max(200).optional(),
  // The search line (13.2, M4 step 2): words and typed filters, read by the server.
  q: z.string().max(200).optional(),
}).refine((q) => q.since === undefined || q.until === undefined || Date.parse(q.since) < Date.parse(q.until), {
  message: "since must come before until",
  path: ["since"],
});
export type CommentListQuery = z.infer<typeof commentListQuerySchema>;

// How many comments each choice of the inbox's filters would show (13.1, M4 step 1). Each part is
// counted with every other filter applied but its own, so a choice's count is what picking it gives.
const countOf = <T extends z.ZodType>(value: T) => z.array(z.strictObject({ value, count: z.int().nonnegative() }));
export const commentFacetsSchema = z.strictObject({
  total: z.int().nonnegative(),
  status: countOf(commentStatusSchema),
  kind: countOf(commentKindSchema),
  environment: countOf(environmentNameSchema),
  group: countOf(z.string()),
  author: z.array(z.strictObject({ id: z.string(), name: z.string(), count: z.int().nonnegative() })),
  claimed: z.array(z.strictObject({ id: z.string(), name: z.string(), count: z.int().nonnegative() })),
  // How many of them wait on whoever asks (D-175): what picking For you gives.
  for_me: z.int().nonnegative(),
});
export type CommentFacets = z.infer<typeof commentFacetsSchema>;
