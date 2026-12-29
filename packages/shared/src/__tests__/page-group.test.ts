import { describe, expect, it } from "vitest";
import { PAGE_GROUP_MAX, fitsPattern, pageGroupOf, pageNamesSchema } from "../comment/page-group";

describe("a page's group (D-077, D-150)", () => {
  it("folds the parts that are values, and keeps the words", () => {
    expect(pageGroupOf("/products/123")).toBe("/products/*");
    expect(pageGroupOf("/products/456?tab=2")).toBe("/products/*");
    expect(pageGroupOf("/orders/ord_8f3k2l9x/lines/7")).toBe("/orders/*/lines/*");
    expect(pageGroupOf("/reports/2026-12-26")).toBe("/reports/*");
    expect(pageGroupOf("/reports/2026-12")).toBe("/reports/*");
    expect(pageGroupOf("/users/3f2b8c1e-9a7d-4e5f-8b6a-1c2d3e4f5a6b")).toBe("/users/*");
    expect(pageGroupOf("/things/64b7f0c2a1e3d4b5c6a7f8e9")).toBe("/things/*");
    expect(pageGroupOf("/blog/my-first-post")).toBe("/blog/my-first-post");
    expect(pageGroupOf("/settings/v2")).toBe("/settings/v2"); // one digit is a word's
    expect(pageGroupOf("/acme/overview")).toBe("/acme/overview");
  });

  it("reads the same page the same way, with or without a slash at the end, a query or a hash", () => {
    expect(pageGroupOf("/")).toBe("/");
    expect(pageGroupOf("")).toBe("/");
    expect(pageGroupOf("/products/")).toBe("/products");
    expect(pageGroupOf("/products#top")).toBe("/products");
    expect(pageGroupOf("/products?page=2")).toBe("/products");
  });

  it("cuts a very long address's group to what the stores keep", () => {
    expect(pageGroupOf(`/${"x".repeat(1000)}`)).toHaveLength(PAGE_GROUP_MAX);
  });

  it("reads a value written with % codes, and leaves a broken one as it is", () => {
    expect(pageGroupOf("/files/%31%32%33")).toBe("/files/*");
    expect(pageGroupOf("/files/%E0%A4%A")).toBe("/files/%E0%A4%A");
  });

  it("gives a named page its name, the first pattern that fits winning, and joins two patterns with one name", () => {
    const names = [
      { pattern: "/blog/*", name: "A blog post" },
      { pattern: "/acme/*/overview", name: "Overview" },
      { pattern: "/store/*/overview", name: "Overview" },
      { pattern: "/docs/**", name: "Docs" },
      { pattern: "/blog/drafts", name: "Never reached" },
    ];
    expect(pageGroupOf("/blog/my-first-post", names)).toBe("A blog post");
    expect(pageGroupOf("/blog/drafts", names)).toBe("A blog post");
    expect(pageGroupOf("/acme/12/overview", names)).toBe("Overview");
    expect(pageGroupOf("/store/x/overview", names)).toBe("Overview");
    expect(pageGroupOf("/docs", names)).toBe("Docs");
    expect(pageGroupOf("/docs/a/b/c", names)).toBe("Docs");
    expect(pageGroupOf("/blog", names)).toBe("/blog"); // * needs a part
    expect(pageGroupOf("/blog/a/b", names)).toBe("/blog/a/b"); // and only one
  });

  it("matches a pattern part by part, never by the letters it starts with", () => {
    expect(fitsPattern("/products-old/1", "/products/*")).toBe(false);
    expect(fitsPattern("/products/1", "/products/*")).toBe(true);
    expect(fitsPattern("/Products/1", "/products/*")).toBe(false);
  });

  it("takes page names only in the shape the settings allow", () => {
    expect(pageNamesSchema.safeParse([{ pattern: "/blog/*", name: "Post" }]).success).toBe(true);
    expect(pageNamesSchema.safeParse([{ pattern: "blog/*", name: "Post" }]).success).toBe(false);
    expect(pageNamesSchema.safeParse([{ pattern: "/blog?x", name: "Post" }]).success).toBe(false);
    expect(pageNamesSchema.safeParse([{ pattern: "/**/x", name: "Post" }]).success).toBe(false);
    expect(pageNamesSchema.safeParse([{ pattern: "/a", name: " " }]).success).toBe(false);
    expect(pageNamesSchema.safeParse([{ pattern: "/a", name: "A" }, { pattern: "/a", name: "B" }]).success).toBe(false);
    expect(pageNamesSchema.safeParse(Array.from({ length: 51 }, (_, i) => ({ pattern: `/p${i}`, name: "P" }))).success).toBe(false);
  });
});
