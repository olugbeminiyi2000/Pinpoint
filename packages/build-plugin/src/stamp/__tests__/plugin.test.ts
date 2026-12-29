import { describe, expect, it } from "vitest";
import { elementId } from "../../ids/element-id";
import { mayHaveJsx, stampFile } from "../stamp-file";

const CODE = "abcdefgh";
const build = (source: string, file = "src/x.tsx") => stampFile(source, { file, mode: "build", code: CODE });

describe("the stamping plugin", () => {
  it("stamps elements with data-pp and component uses with data-pp-at, numbered in source order", async () => {
    const { code, piece } = await build(`"use client";\nexport function Card() {\n  return <div><Title /><span>x</span></div>;\n}`);
    expect(code).toContain(`<div data-pp="${elementId(CODE, 0)}">`);
    expect(code).toContain(`<Title data-pp-at="${elementId(CODE, 1)}" />`);
    expect(code).toContain(`<span data-pp="${elementId(CODE, 2)}">`);
    expect(piece).toEqual({
      file: "src/x.tsx",
      code: CODE,
      noRoot: [],
      elements: [
        { line: 3, col: 9, tag: "div", kind: "drawn", component: "Card" },
        { line: 3, col: 14, tag: "Title", kind: "usage", component: "Card" },
        { line: 3, col: 23, tag: "span", kind: "drawn", component: "Card" },
      ],
    });
  });

  it("writes the stamp after a spread, so passed-on props cannot overwrite it", async () => {
    const { code } = await build(`"use client";\nfunction Box(props) { return <div {...props} />; }`);
    expect(code.indexOf("{...props}")).toBeLessThan(code.indexOf("data-pp="));
  });

  it("skips fragments and tags stamped by hand, which take no position", async () => {
    const { code, piece } = await build(
      `"use client";\nimport { Fragment } from "react";\nfunction A() { return <Fragment><b data-pp="mine" /><>{1}</><i /></Fragment>; }`,
    );
    expect(code).toContain(`data-pp="mine"`);
    expect(code).toContain(`<i data-pp="${elementId(CODE, 0)}"`);
    expect(piece!.elements.map((e) => e.tag)).toEqual(["i"]);
  });

  it("names dotted components and keeps line numbers", async () => {
    const { code, piece } = await build(`"use client";\n\n\nconst Menu = () => <motion.div />;`);
    expect(code.split("\n")[3]).toContain("data-pp-at=");
    expect(piece!.elements[0]).toMatchObject({ line: 4, tag: "motion.div", kind: "usage", component: "Menu" });
  });

  it("passes server components' uses on, and lists those that return no tag", async () => {
    const { code, piece } = await build(`export function Page({ x }) { return <main>{x}</main>; }\nexport function Pass({ children }) { return children; }`);
    expect(code).toMatch(/<main data-pp="[a-z0-9]+" data-pp-sc=/);
    expect(piece!.noRoot).toEqual(["Pass"]);
  });

  it("writes readable ids and no piece in dev mode", async () => {
    const { code, piece } = await stampFile(`"use client";\nconst A = () => <p />;`, { file: "src/a.jsx", mode: "dev", code: "" });
    expect(code).toContain(`data-pp="src/a.jsx:2:16"`);
    expect(piece).toBeNull();
  });

  it("gives the same output for the same input", async () => {
    const source = `export function A({ t }) { return <h1>{t}</h1>; }`;
    expect(JSON.stringify(await build(source))).toBe(JSON.stringify(await build(source)));
  });

  it("leaves a file with no tag as it is, without parsing it", async () => {
    const source = "export const total = (a: number, b: number) => a + b;";
    expect(mayHaveJsx(source)).toBe(false);
    const result = await build(source);
    expect(result.code).toBe(source);
    expect(result.piece).toEqual({ file: "src/x.tsx", code: CODE, elements: [], noRoot: [] });
  });

  it("never calls a file with a tag tag-free", () => {
    for (const s of ["<div/>", "<>x</>", "<A.B />", "<_x />", "<$y />", "a<b"]) expect(mayHaveJsx(s), s).toBe(true);
    for (const s of ["a < b", "x<1", "let a = 1;"]) expect(mayHaveJsx(s), s).toBe(false);
  });
});
