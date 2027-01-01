// What the inbox's comments page reads (13.1, M4 step 3), in zod/mini so the inbox's bundle stays
// small. Each reads only the parts the page shows from the server's own answers (the list, the
// counts, one comment); a test parses the server's full schemas' examples with these, so they can
// never drift apart.
import * as z from "zod/mini";
import { SCREEN_LEFT_OUT } from "../brief/format-brief";
import { STATUS_WORDS } from "../comment/status-words";

export { SCREEN_LEFT_OUT, STATUS_WORDS };

export const COMMENT_KINDS = ["change", "bug", "question", "note"] as const;
export const COMMENT_STATUSES = ["open", "reopened", "in_progress", "fixed", "live", "answered", "accepted", "wont_do"] as const;
export const ENVIRONMENTS = ["local", "demo", "production"] as const;
export type Kind = (typeof COMMENT_KINDS)[number];
export type Status = (typeof COMMENT_STATUSES)[number];
export type Environment = (typeof ENVIRONMENTS)[number];

const person = z.object({ name: z.string() });

// One line of the list.
export const commentLineSchema = z.object({
  number: z.string(),
  kind: z.enum(COMMENT_KINDS),
  status: z.enum(COMMENT_STATUSES),
  title: z.nullable(z.string()),
  text: z.string(),
  author: person,
  environment: z.enum(ENVIRONMENTS),
  plain_name: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
  page_url: z.string(),
  page_group: z.string(),
  claimed_by: z.nullable(person),
  claimed_at: z.nullable(z.string()),
  passed_to: z.optional(z.nullable(person)), // who it was last passed on to: they may mark it fixed (D-177)
});
export type CommentLine = z.infer<typeof commentLineSchema>;

export const commentLinesSchema = z.object({ items: z.array(commentLineSchema), next: z.nullable(z.string()) });
export type CommentLines = z.infer<typeof commentLinesSchema>;

const countOf = <T extends z.ZodMiniType>(value: T) => z.array(z.object({ value, count: z.number() }));
const peopleCount = z.array(z.object({ id: z.string(), name: z.string(), count: z.number() }));

// How many comments each choice of a filter would show.
export const commentCountsSchema = z.object({
  total: z.number(),
  status: countOf(z.enum(COMMENT_STATUSES)),
  kind: countOf(z.enum(COMMENT_KINDS)),
  environment: countOf(z.enum(ENVIRONMENTS)),
  group: countOf(z.string()),
  author: peopleCount,
  claimed: peopleCount,
  for_me: z.number(), // what waits on whoever asks (D-175)
});
export type CommentCounts = z.infer<typeof commentCountsSchema>;

// A link or image added to a comment (D-156).
export const extraSchema = z.object({ id: z.string(), kind: z.enum(["link", "image"]), url: z.nullable(z.string()), label: z.nullable(z.string()), width: z.nullable(z.number()), height: z.nullable(z.number()), by: z.nullable(person), at: z.string() });
export type Extra = z.infer<typeof extraSchema>;

// One comment in full, as the comments page shows it (M4 step 4): what it says, its pictures,
// what happened before it, its places in the code and its thread.
const rect = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });
const location = z.object({ file: z.string(), line: z.number(), col: z.number(), tag: z.nullable(z.string()), component: z.nullable(z.string()), shared: z.boolean() });
export const threadEventSchema = z.object({
  type: z.enum(["created", "reply", "status", "claimed", "fix_linked", "fix_live", "commit_mentioned", "passed", "extra_added", "tagged", "cleared"]),
  by: z.nullable(person),
  text: z.nullable(z.string()),
  from_status: z.nullable(z.enum(COMMENT_STATUSES)),
  to_status: z.nullable(z.enum(COMMENT_STATUSES)),
  commit: z.nullable(z.string()),
  to: z.nullable(person),
  at: z.string(),
});
export type ThreadLine = z.infer<typeof threadEventSchema>;

export const chosenCommentSchema = z.object({
  number: z.string(),
  kind: z.enum(COMMENT_KINDS),
  status: z.enum(COMMENT_STATUSES),
  title: z.nullable(z.string()),
  text: z.string(),
  author: person,
  environment: z.enum(ENVIRONMENTS),
  commit: z.nullable(z.string()),
  changed: z.boolean(),
  page: z.object({
    url: z.string(),
    title: z.string(),
    browser: z.string(),
    viewport: z.object({ width: z.number(), height: z.number(), dpr: z.number(), visible: z.optional(z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() })) }),
  }),
  app_context: z.record(z.string(), z.unknown()),
  anchor: z.object({ rect, scroll: z.object({ x: z.number(), y: z.number() }), area: z.nullable(rect), words: z.nullable(z.object({ exact: z.string(), prefix: z.string(), suffix: z.string() })) }),
  plain_name: z.string(),
  code_location: z.object({ source: z.enum(["readable", "manifest", "none"]), drawn_at: z.nullable(location), used_at: z.array(location), leading: z.nullable(location), fiber_found: z.boolean() }),
  requests: z.array(z.object({ method: z.string(), url: z.string(), status: z.nullable(z.number()), ms: z.nullable(z.number()), at: z.string() })),
  errors: z.array(z.object({ kind: z.enum(["error", "rejection", "console"]), message: z.string(), source: z.nullable(z.string()), at: z.string() })),
  steps: z.array(z.object({ kind: z.enum(["click", "key"]), name: z.string(), key: z.nullable(z.string()), path: z.string(), wrote: z.boolean(), at: z.string() })),
  pictures: z.array(z.object({ id: z.string(), kind: z.enum(["screen", "close_up"]), width: z.number(), height: z.number(), bytes: z.number(), mixed: z.boolean() })),
  screen_left_out: z.nullable(z.enum(["no_space", "removed"])),
  claimed_by: z.nullable(person),
  passed_to: z.nullable(person),
  extras: z.array(extraSchema),
  fix_commit: z.nullable(z.string()),
  thread: z.array(threadEventSchema),
  created_at: z.string(),
  updated_at: z.string(),
});
export type ChosenComment = z.infer<typeof chosenCommentSchema>;

// Who a comment may be passed on to (D-155): the project's people who may see it, but the asker.
export const passTargetsSchema = z.object({ items: z.array(z.object({ id: z.string(), name: z.string() })) });
export type PassTarget = z.infer<typeof passTargetsSchema>["items"][number];

// A picture's short-lived address (rule 4).
export const fileTicketSchema = z.object({ url: z.string(), expires_at: z.string() });

// Where an image added to a comment is sent, with PUT, and until when (D-156).
export const uploadAddressSchema = z.object({ upload_url: z.string(), expires_at: z.string() });
