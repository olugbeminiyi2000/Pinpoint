// The inbox's own small schemas (13.1, M4 step 3) read the server's answers: every part they read
// is one the server's full schemas give, with the same values, so the two never drift apart.
import { describe, expect, it } from "vitest";
import { commentFacetsSchema, commentKindSchema, commentSchema, commentStatusSchema, commentSummarySchema, environmentNameSchema } from "../comment/comment-schemas";
import { chosenCommentSchema, COMMENT_KINDS, COMMENT_STATUSES, commentCountsSchema, commentLineSchema, ENVIRONMENTS } from "../inbox/inbox-schemas";
import { exampleComment } from "../testing/examples";

const sorted = (values: readonly string[]) => [...values].sort();

describe("the inbox's schemas", () => {
  it("know every kind, status and environment the server has, and no other", () => {
    expect(sorted(COMMENT_KINDS)).toEqual(sorted(commentKindSchema.options));
    expect(sorted(COMMENT_STATUSES)).toEqual(sorted(commentStatusSchema.options));
    expect(sorted(ENVIRONMENTS)).toEqual(sorted(environmentNameSchema.options));
  });

  it("read only parts the server's list line and comment give", () => {
    for (const key of Object.keys(commentLineSchema.shape)) expect(Object.keys(commentSummarySchema.shape)).toContain(key);
    for (const key of Object.keys(chosenCommentSchema.shape)) expect(Object.keys(commentSchema.shape)).toContain(key);
    for (const key of Object.keys(commentCountsSchema.shape)) expect(Object.keys(commentFacetsSchema.shape)).toContain(key);
  });

  it("read the server's own answers", () => {
    const comment = commentSchema.parse(exampleComment({ claimed_by: { name: "Grace Hopper" }, status: "in_progress" }));
    expect(chosenCommentSchema.parse(comment).claimed_by).toEqual({ name: "Grace Hopper" });
    const line = commentSummarySchema.parse({
      ...Object.fromEntries(Object.keys(commentSummarySchema.shape).filter((k) => k in comment).map((k) => [k, comment[k as keyof typeof comment]])),
      page_url: comment.page.url,
      page_group: "/products/*",
      leading: comment.code_location.leading,
      claimed_by: { name: "Grace Hopper" },
      claimed_at: comment.created_at,
    });
    expect(commentLineSchema.parse(line)).toMatchObject({ number: comment.number, page_group: "/products/*", claimed_by: { name: "Grace Hopper" } });
    const counts = commentFacetsSchema.parse({ total: 2, status: [{ value: "open", count: 2 }], kind: [{ value: "bug", count: 2 }], environment: [{ value: "local", count: 2 }], group: [{ value: "/a", count: 2 }], author: [{ id: "p-1", name: "Ada", count: 2 }], claimed: [], for_me: 0 });
    expect(commentCountsSchema.parse(counts)).toEqual(counts);
  });
});
