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

export const commentNumberSchema = z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,31}-[1-9][0-9]{0,9}$/, "a comment number looks like SAMPLE-12");

export const newCommentSchema = z.strictObject({
  client_id: z.uuid(),
  kind: commentKindSchema,
  title: z.string().trim().min(1).max(COMMENT_TITLE_MAX).nullable(),
  text: z.string().trim().min(1, "write what should change").max(COMMENT_TEXT_CEILING),
  environment: environmentNameSchema,
  commit: commitSchema.nullable(),
  changed: z.boolean(),
  page: pageSchema,
  app_context: appContextSchema,
  anchor: anchorSchema,
  plain_name: z.string().min(1).max(200),
  tag: z.string().min(1).max(100),
  requests: z.array(requestRecordSchema).max(MAX_REQUESTS),
  errors: z.array(errorRecordSchema).max(MAX_ERRORS),
  steps: z.array(stepRecordSchema).max(MAX_STEPS),
  for_person: z.string().min(1).max(64).nullable().optional(),
  tagged: z.array(z.string().min(1).max(64)).max(TAGGED_MOST).optional(),
});
export type NewComment = z.infer<typeof newCommentSchema>;

export const personSchema = z.strictObject({ name: z.string().min(1).max(200) });

export const threadEventTypeSchema = z.enum(["created", "reply", "status", "claimed", "fix_linked", "fix_live", "commit_mentioned", "passed", "extra_added", "tagged", "cleared"]);
export const threadEventSchema = z.strictObject({
  type: threadEventTypeSchema,
  by: personSchema.nullable(),
  text: z.string().nullable(),
  from_status: commentStatusSchema.nullable(),
  to_status: commentStatusSchema.nullable(),
  commit: commitSchema.nullable(),
  to: personSchema.nullable(),
  at: z.iso.datetime(),
});
export type ThreadEvent = z.infer<typeof threadEventSchema>;

export const extraSchema = z.strictObject({
  id: z.uuid(),
  kind: z.enum(["link", "image"]),
  url: z.string().nullable(),
  label: z.string().nullable(),
  width: z.number().int().positive().nullable(),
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
  screen_left_out: z.enum(["no_space", "removed"]).nullable(),
  claimed_by: personSchema.nullable(),
  passed_to: personSchema.nullable(),
  extras: z.array(extraSchema),
  fix_commit: commitSchema.nullable(),
  thread: z.array(threadEventSchema),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
});
export type Comment = z.infer<typeof commentSchema>;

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
  page_group: z.string(),
  leading: codeLocationSchema.shape.leading,
  claimed_by: personSchema.nullable(),
  claimed_at: z.iso.datetime().nullable(),
  passed_to: personSchema.nullable(),
});
export type CommentSummary = z.infer<typeof commentSummarySchema>;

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
  close_up: z.uuid().nullable(),
  mine: z.strictObject({ made: z.boolean(), claimed: z.boolean(), passed: z.boolean(), tagged: z.boolean() }),
});
export type Pin = z.infer<typeof pinSchema>;
export const pinsSchema = z.strictObject({ items: z.array(pinSchema), more: z.boolean() });
export type Pins = z.infer<typeof pinsSchema>;
export const pinsQuerySchema = z.strictObject({
  env: environmentNameSchema,
  page: z.string().min(1).max(4096).startsWith("/"),
});

const personIdSchema = z.string().min(1).max(64).regex(/^[A-Za-z0-9-]+$/, "a person's id is letters, digits and -");

function oneOrMore<T extends z.ZodType<unknown, string>>(item: T) {
  return z.string().min(1).max(200).transform((text) => text.split(",").map((part) => part.trim())).pipe(z.array(item).min(1));
}

export const commentListQuerySchema = pageQuerySchema.extend({
  environment: environmentNameSchema.optional(),
  status: oneOrMore(commentStatusSchema).optional(),
  kind: oneOrMore(commentKindSchema).optional(),
  page: z.string().min(1).max(500).regex(/^\/[^?#]*$/, "a page is a path starting with /, with no ? or #").optional(),
  file: z.string().trim().min(1).max(500).transform((file) => file.replace(/\/+$/, "")).pipe(z.string().min(1)).optional(),
  mine: z.literal("true").transform(() => true).optional(),
  for_me: z.literal("true").transform(() => true).optional(),
  author: oneOrMore(personIdSchema).optional(),
  claimed: oneOrMore(personIdSchema).optional(),
  since: z.iso.datetime({ offset: true }).optional(),
  until: z.iso.datetime({ offset: true }).optional(),
  group: z.string().min(1).max(200).optional(),
  q: z.string().max(200).optional(),
}).refine((q) => q.since === undefined || q.until === undefined || Date.parse(q.since) < Date.parse(q.until), {
  message: "since must come before until",
  path: ["since"],
});
export type CommentListQuery = z.infer<typeof commentListQuerySchema>;

const countOf = <T extends z.ZodType>(value: T) => z.array(z.strictObject({ value, count: z.int().nonnegative() }));
export const commentFacetsSchema = z.strictObject({
  total: z.int().nonnegative(),
  status: countOf(commentStatusSchema),
  kind: countOf(commentKindSchema),
  environment: countOf(environmentNameSchema),
  group: countOf(z.string()),
  author: z.array(z.strictObject({ id: z.string(), name: z.string(), count: z.int().nonnegative() })),
  claimed: z.array(z.strictObject({ id: z.string(), name: z.string(), count: z.int().nonnegative() })),
  for_me: z.int().nonnegative(),
});
export type CommentFacets = z.infer<typeof commentFacetsSchema>;
