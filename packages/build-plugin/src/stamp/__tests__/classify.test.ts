import { transformSync, traverse, type PluginObj } from "@babel/core";
import * as t from "@babel/types";
import { describe, expect, it } from "vitest";
import { componentOf, isComponentName, stampKind, type StampKind } from "../classify";

type Seen = { tag: string; kind: StampKind | null; component: string | null };

// Runs our rules on every opening tag of `source`, in source order.
function classify(source: string): Seen[] {
  const seen: Seen[] = [];
  const collector: PluginObj = {
    visitor: {
      JSXOpeningElement(path) {
        seen.push({ tag: source.slice(path.node.name.start!, path.node.name.end!), kind: stampKind(path), component: componentOf(path) });
      },
    },
  };
  transformSync(source, { babelrc: false, configFile: false, parserOpts: { plugins: ["jsx"] }, plugins: [collector] });
  return seen;
}

// The ground truth: what the real JSX compiler turns the tag into. Text ("div") means the
// browser draws it; anything else is a reference to a component.
function compilerKind(tag: string): StampKind {
  const result = transformSync(`<${tag} />;`, {
    babelrc: false,
    configFile: false,
    ast: true,
    code: false,
    plugins: [["@babel/plugin-transform-react-jsx", { runtime: "classic", pragma: "h", throwIfNamespace: false }]],
  });
  let kind: StampKind | null = null;
  traverse(result!.ast!, {
    CallExpression(path) {
      if (t.isIdentifier(path.node.callee, { name: "h" })) kind = t.isStringLiteral(path.node.arguments[0]) ? "drawn" : "usage";
    },
  });
  if (kind === null) throw new Error(`the compiler made no call for <${tag}>`);
  return kind;
}

// A small fixed-seed random generator, so a failure can be run again exactly.
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

// Random names of every shape JSX allows: plain (letters, digits, _, $, -, non-English
// letters), dotted (a.b.C) and namespaced (a:b).
function randomTags(count: number): string[] {
  const next = random(20261209);
  const pick = (chars: string) => chars[Math.floor(next() * chars.length)]!;
  const first = "abcxyzABCXYZ_$ñÑéÉ";
  const rest = "abcAZ09_$-ñÑ";
  const word = (dash: boolean) => {
    let w = pick(first);
    const length = Math.floor(next() * 6);
    for (let i = 0; i < length; i++) w += pick(dash ? rest : rest.replace("-", ""));
    return w;
  };
  return Array.from({ length: count }, () => {
    const shape = next();
    if (shape < 0.7) return word(true);
    if (shape < 0.9) return Array.from({ length: 2 + Math.floor(next() * 2) }, () => word(false)).join(".");
    return `${word(true)}:${word(true)}`;
  });
}

describe("which tags are elements and which are components", () => {
  const named = [
    "div", "span", "button", "svg", "foreignObject", "a", "class", "my-widget", "x-Y",
    "Card", "OrderTotalCard", "A", "_private", "$x", "ñame", "Ñame", "éclair", "My-Widget",
    "motion.div", "Foo.Bar", "a.b.c", "this", "this.Comp", "svg:rect", "xlink:Href",
  ];

  it.each(named)("<%s> gets what the JSX compiler makes of it", (tag) => {
    expect(classify(`<${tag} />;`)[0]!.kind).toBe(compilerKind(tag));
  });

  it("agrees with the JSX compiler on 600 random tag names", () => {
    const wrong = randomTags(600)
      .map((tag) => ({ tag, ours: classify(`<${tag} />;`)[0]!.kind, compiler: compilerKind(tag) }))
      .filter((row) => row.ours !== row.compiler);
    expect(wrong).toEqual([]);
  });

  it("gets the cases a first-letter test gets wrong", () => {
    const kinds = Object.fromEntries(classify("<><motion.div /><My-Widget /><this /></>;").map((s) => [s.tag, s.kind]));
    expect(kinds).toEqual({ "motion.div": "usage", "My-Widget": "drawn", this: "usage" });
  });
});

describe("fragments are known by where their name comes from", () => {
  const kindOf = (source: string, tag: string) => classify(source).find((s) => s.tag === tag)!.kind;

  it("skips React's Fragment however it is imported", () => {
    expect(kindOf(`import { Fragment } from "react"; <Fragment />;`, "Fragment")).toBeNull();
    expect(kindOf(`import { Fragment as F } from "react"; <F />;`, "F")).toBeNull();
    expect(kindOf(`import React from "react"; <React.Fragment />;`, "React.Fragment")).toBeNull();
    expect(kindOf(`import * as R from "react"; <R.Fragment />;`, "R.Fragment")).toBeNull();
    expect(kindOf(`<React.Fragment />;`, "React.Fragment")).toBeNull();
  });

  it("stamps a component of your own that is called Fragment", () => {
    expect(kindOf(`function Fragment() { return null; } <Fragment />;`, "Fragment")).toBe("usage");
    expect(kindOf(`import { Fragment } from "./my-ui"; <Fragment />;`, "Fragment")).toBe("usage");
    expect(kindOf(`import UI from "./my-ui"; <UI.Fragment />;`, "UI.Fragment")).toBe("usage");
  });
});

describe("the component a tag sits in", () => {
  const componentsOf = (source: string) => Object.fromEntries(classify(source).map((s) => [s.tag, s.component]));

  it("finds the component, passing over helpers and callbacks", () => {
    const source = `
      export function OrderList({ items }) {
        const renderRow = (item) => <tr />;
        return <table>{items.map((item) => <li />)}</table>;
      }`;
    expect(componentsOf(source)).toEqual({ tr: "OrderList", table: "OrderList", li: "OrderList" });
  });

  it("names a nameless function by the variable it is stored in, through memo and forwardRef", () => {
    expect(componentsOf(`const Card = memo(() => <div />);`)).toEqual({ div: "Card" });
    expect(componentsOf(`const Field = React.forwardRef(function (props, ref) { return <input />; });`)).toEqual({ input: "Field" });
    expect(componentsOf(`const Total = (p) => <b />;`)).toEqual({ b: "Total" });
  });

  it("does not take a constant in capitals for a component when a callback is stored in it through a call (D-185)", () => {
    expect(componentsOf(`const ROWS = items.map((item) => <tr />);`)).toEqual({ tr: null });
    expect(componentsOf(`function Table() { const CELLS = Array.from({ length: 3 }, () => <td />); return <table />; }`)).toEqual({ td: "Table", table: "Table" });
    // Its own name, or a plain arrow stored in it, still names a component.
    expect(componentsOf(`function PDF() { return <iframe />; }`)).toEqual({ iframe: "PDF" });
    expect(componentsOf(`const UI = () => <main />;`)).toEqual({ main: "UI" });
    expect(componentsOf(`const Card = memo(() => <div />);`)).toEqual({ div: "Card" });
  });

  it("finds class components through their methods", () => {
    expect(componentsOf(`class Panel extends React.Component { render() { return <section />; } }`)).toEqual({ section: "Panel" });
  });

  it("gives nothing when no component name can be found", () => {
    expect(componentsOf(`export default function () { return <main />; }`)).toEqual({ main: null });
    expect(componentsOf(`const rows = data.map((d) => <tr />);`)).toEqual({ tr: null });
  });

  it("uses React's own test of a component name", () => {
    expect([isComponentName("Card"), isComponentName("card"), isComponentName("_Card"), isComponentName("Ñame")]).toEqual([
      true, false, false, false,
    ]);
  });
});
