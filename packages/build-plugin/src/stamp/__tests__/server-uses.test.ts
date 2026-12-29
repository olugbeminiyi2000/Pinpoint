import { describe, expect, it } from "vitest";
import { transform } from "./stamp-for-tests";

// What the server pass-on writes into the code (D-029). How it behaves in real React, with a
// stand-in for the server, is tested beside the chain reader:
// packages/widget/src/chain/__tests__/server-components.test.ts

describe("what the transform writes", () => {
  it("keeps destructured props, their defaults and their type", () => {
    const { code } = transform(
      `type P = { title: string };
function Card({ title }: P = { title: "x" }) {
  return <h2>{title}</h2>;
}`,
      true,
      true,
    );
    expect(code).toContain("function Card(_ppProps: P)");
    expect(code).toContain('} = _ppProps === undefined ? {\n    title: "x"\n  } : _ppProps;');
    expect(code).toMatch(/data-pp-sc=\{\[_ppProps\?\.\["data-pp-at"\], _ppProps\?\.\["data-pp-sc"\]\]\.filter\(Boolean\)\.join\(" "\) \|\| undefined\}/);
  });

  it("writes the pass-on last, after a spread, so the spread cannot overwrite it", () => {
    const { code } = transform(`function Box(props) { return <div {...props} />; }`);
    expect(code.indexOf("{...props}")).toBeLessThan(code.indexOf("data-pp-sc"));
  });

  it("gives an arrow component a body and a props name", () => {
    const { code } = transform(`const Tag = ({ label }) => <em>{label}</em>;`);
    expect(code).toMatch(/const Tag = _ppProps => \{\s+const \{\s+label\s+\} = _ppProps;\s+return <em/);
  });

  it("reports a component that returns no tag, and leaves it alone", () => {
    const { code, report } = transform(`function Pass({ children }) { return children; }`);
    expect(report.noRoot).toEqual(["Pass"]);
    expect(code).not.toContain("data-pp-sc");
  });

  it("does not report a component that returns nothing, such as a page that only redirects (D-185)", () => {
    const page = transform(`export default async function Page({ params }) { const { id } = await params; redirect("/x/" + id); }`);
    expect(page.report.noRoot).toEqual([]);
    expect(page.code).not.toContain("data-pp-sc");
    // An empty return gives nothing either.
    expect(transform(`function Stop({ on }) { if (on) return; redirect("/"); }`).report.noRoot).toEqual([]);
    // A return inside a callback is not the component's own.
    expect(transform(`function Gone() { const f = () => { return 1; }; notFound(); }`).report.noRoot).toEqual([]);
    // One that returns a value on some path is still reported.
    expect(transform(`function Maybe({ children, on }) { if (!on) redirect("/"); return children; }`).report.noRoot).toEqual(["Maybe"]);
  });

  it("leaves client files, helpers and nested callbacks alone", () => {
    expect(transform(`"use client";\nfunction Card() { return <div />; }`).code).not.toContain("data-pp-sc");
    expect(transform(`function renderRow() { return <tr />; }`).code).not.toContain("data-pp-sc");
    const { code } = transform(`function List({ items }) { return <ul>{items.map((i) => <li key={i} />)}</ul>; }`);
    expect(code.match(/data-pp-sc=/g)).toHaveLength(1); // on <ul>, not on the callback's <li>
  });
});
