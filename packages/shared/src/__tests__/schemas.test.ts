import { describe, expect, it } from "vitest";
import {
  MAX_CONTEXT_KEYS,
  MAX_REQUESTS,
  PAGE_SIZE_DEFAULT,
  anchorSchema,
  appContextSchema,
  buildManifestSchema,
  commentNumberSchema,
  elementIdSchema,
  newCommentSchema,
  pageQuerySchema,
  parseReadableId,
  pieceSchema,
  projectKeySchema,
  uploadRequestSchema,
} from "../index";
import { exampleAnchor, exampleNewComment } from "../testing/examples";

const firstPath = (result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  result.success ? null : result.error!.issues[0]!.path.join(".");

describe("element ids", () => {
  it("accepts a stamped id and a readable one", () => {
    expect(elementIdSchema.safeParse("k3x9m2pq7").success).toBe(true);
    expect(elementIdSchema.safeParse("k3x9m2pqa12").success).toBe(true);
    expect(elementIdSchema.safeParse("src/app/layout.tsx:18:4").success).toBe(true);
  });

  it("refuses anything else", () => {
    for (const bad of ["", "k3x9m2p", "K3X9M2PQ7", "k3x9m2pq7!", "src/app/layout.tsx:18", "layout.tsx:a:4", " x.tsx:1:2", "<script>"]) {
      expect(elementIdSchema.safeParse(bad).success, bad).toBe(false);
    }
  });

  it("reads file, line and column from a readable id only", () => {
    expect(parseReadableId("src/orders/components/orders-list.tsx:120:14")).toEqual({
      file: "src/orders/components/orders-list.tsx",
      line: 120,
      col: 14,
    });
    expect(parseReadableId("k3x9m2pq7")).toBeNull();
  });
});

describe("the manifest", () => {
  const piece = {
    file: "src/components/card.tsx",
    code: "k3x9m2pq",
    elements: [{ line: 12, col: 4, tag: "div", kind: "drawn", component: "Card" }],
    noRoot: [],
  };

  it("accepts a piece and a manifest as the build plugin writes them", () => {
    expect(pieceSchema.safeParse(piece).success).toBe(true);
    const manifest = {
      project: "sample",
      commit: "60b66de2f1c3a4b5d6e7f8091a2b3c4d5e6f7a8b",
      changed: false,
      created_at: "2026-12-14T10:00:00.000Z",
      shared_folders: ["src/components"],
      files: { k3x9m2pq: { file: piece.file, piece: "a".repeat(64) } },
    };
    expect(buildManifestSchema.safeParse(manifest).success).toBe(true);
    expect(buildManifestSchema.safeParse({ ...manifest, commit: null }).success).toBe(true);
  });

  it("refuses a file code with a letter base32 leaves out, and unknown keys", () => {
    expect(firstPath(pieceSchema.safeParse({ ...piece, code: "k3x9m2pi" }))).toBe("code");
    expect(pieceSchema.safeParse({ ...piece, extra: 1 }).success).toBe(false);
    expect(firstPath(pieceSchema.safeParse({ ...piece, elements: [{ ...piece.elements[0], line: 0 }] }))).toBe("elements.0.line");
  });
});

describe("a new comment", () => {
  it("accepts the example", () => {
    const result = newCommentSchema.safeParse(exampleNewComment());
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it("refuses empty text, even when it is only spaces", () => {
    expect(firstPath(newCommentSchema.safeParse(exampleNewComment({ text: "   " })))).toBe("text");
  });

  it("refuses more requests than the loader keeps", () => {
    const one = exampleNewComment().requests[0]!;
    const many = Array.from({ length: MAX_REQUESTS + 1 }, () => one);
    expect(firstPath(newCommentSchema.safeParse(exampleNewComment({ requests: many })))).toBe("requests");
  });

  it("refuses a field it does not know, so a typo is never stored silently", () => {
    expect(newCommentSchema.safeParse({ ...exampleNewComment(), txet: "x" }).success).toBe(false);
  });

  it("takes an optional title of up to 120 characters, and null for none (D-061)", () => {
    expect(newCommentSchema.parse(exampleNewComment({ title: "  Refund button is hidden " })).title).toBe("Refund button is hidden");
    expect(newCommentSchema.parse(exampleNewComment({ title: null })).title).toBeNull();
    expect(firstPath(newCommentSchema.safeParse(exampleNewComment({ title: "x".repeat(121) })))).toBe("title");
    expect(firstPath(newCommentSchema.safeParse(exampleNewComment({ title: "   " })))).toBe("title"); // none is null, never empty
  });

  it("refuses a comment without a client id, which keeps retries from making two", () => {
    const { client_id: _unused, ...rest } = exampleNewComment();
    void _unused;
    expect(firstPath(newCommentSchema.safeParse(rest))).toBe("client_id");
  });
});

describe("the anchor", () => {
  it("accepts picked words and a dragged area", () => {
    const anchor = exampleAnchor({ words: { exact: "12,480", prefix: "$", suffix: " this month" }, area: { x: 4, y: 2, w: 40, h: 10 } });
    expect(anchorSchema.safeParse(anchor).success).toBe(true);
  });

  it("refuses more than 32 characters around picked words", () => {
    const anchor = exampleAnchor({ words: { exact: "x", prefix: "a".repeat(33), suffix: "" } });
    expect(firstPath(anchorSchema.safeParse(anchor))).toBe("words.prefix");
  });

  it("refuses a box with a negative size", () => {
    expect(firstPath(anchorSchema.safeParse(exampleAnchor({ rect: { x: 0, y: 0, w: -1, h: 2 } })))).toBe("rect.w");
  });
});

describe("small shapes", () => {
  it("keeps the app's context short", () => {
    const many = Object.fromEntries(Array.from({ length: MAX_CONTEXT_KEYS + 1 }, (_, i) => [`k${i}`, i]));
    expect(appContextSchema.safeParse(many).success).toBe(false);
    expect(appContextSchema.safeParse({ store: "main", count: 3, open: true, none: null }).success).toBe(true);
    expect(appContextSchema.safeParse({ deep: { a: 1 } }).success).toBe(false);
  });

  it("checks project keys and comment numbers", () => {
    expect(projectKeySchema.safeParse("sample").success).toBe(true);
    expect(projectKeySchema.safeParse("Sample").success).toBe(false);
    expect(projectKeySchema.safeParse("-sample").success).toBe(false);
    expect(commentNumberSchema.safeParse("SAMPLE-12").success).toBe(true);
    expect(commentNumberSchema.safeParse("SAMPLE-0").success).toBe(false);
    expect(commentNumberSchema.safeParse("sample-12").success).toBe(false);
  });

  it("pages by 25 unless asked, and never more than 100", () => {
    expect(pageQuerySchema.parse({})).toEqual({ limit: PAGE_SIZE_DEFAULT });
    expect(pageQuerySchema.parse({ limit: "50" }).limit).toBe(50);
    expect(pageQuerySchema.safeParse({ limit: "101" }).success).toBe(false);
    expect(pageQuerySchema.safeParse({ limit: "0" }).success).toBe(false);
  });

  it("takes only WebP pictures, at most 1600 pixels wide", () => {
    const upload = { comment: "SAMPLE-1", kind: "close_up", width: 400, height: 120, bytes: 9000, content_type: "image/webp", mixed: false };
    expect(uploadRequestSchema.safeParse(upload).success).toBe(true);
    // Whether the page changed while it was copied is always said (D-063).
    const unsaid: Partial<typeof upload> = { ...upload };
    delete unsaid.mixed;
    expect(firstPath(uploadRequestSchema.safeParse(unsaid))).toBe("mixed");
    expect(firstPath(uploadRequestSchema.safeParse({ ...upload, content_type: "image/png" }))).toBe("content_type");
    expect(firstPath(uploadRequestSchema.safeParse({ ...upload, width: 1601 }))).toBe("width");
  });
});
