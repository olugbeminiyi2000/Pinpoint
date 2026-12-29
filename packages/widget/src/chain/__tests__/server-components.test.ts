// @vitest-environment jsdom
import { transformSync } from "@babel/core";
import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { transform } from "../../../../build-plugin/src/stamp/__tests__/stamp-for-tests";
import { readChain } from "../read-chain";

// Server components and the chain (D-029): source stamped by the build plugin's real rules,
// run in real React, with a stand-in for the server side of React Server Components.

// Runs transformed components: JSX compiled to React.createElement, then evaluated.
type Comp = React.FC;
function load<N extends string>(source: string, names: N[], passOn = true): Record<N, Comp> {
  const { code } = transform(source, passOn);
  const js = transformSync(code, {
    babelrc: false,
    configFile: false,
    plugins: [["@babel/plugin-transform-react-jsx", { runtime: "classic" }]],
  })!.code!;
  return new Function("React", `${js}\nreturn { ${names.join(", ")} };`)(React);
}

// A stand-in for the server side of React Server Components: every server component is run
// here as a plain function and replaced by what it returns, so React in the page never sees
// it, exactly as in Next. Client components stay as components.
function serverRender(node: React.ReactNode, server: Set<unknown>): React.ReactNode {
  if (Array.isArray(node)) return node.map((n) => serverRender(n, server));
  if (!React.isValidElement(node)) return node;
  const props = node.props as Record<string, unknown>;
  if (server.has(node.type)) return serverRender((node.type as (p: unknown) => React.ReactNode)(props), server);
  if (props.children === undefined) return node;
  return React.cloneElement(node, undefined, serverRender(props.children as React.ReactNode, server));
}

const cleanups: Array<() => void> = [];
function draw(node: React.ReactNode): void {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  flushSync(() => root.render(node));
  cleanups.push(() => {
    root.unmount();
    host.remove();
  });
}
afterEach(() => cleanups.splice(0).forEach((undo) => undo()));
const chainOf = (selector: string) => readChain(document.querySelector(selector)!).usedAt;

const SHELL_PAGE = `
function Shell({ children }) {
  return <main className="shell">{children}</main>;
}
function Page() {
  return (
    <div>
      <Shell>
        <b id="one">1</b>
      </Shell>
      <Shell>
        <b id="two">2</b>
      </Shell>
    </div>
  );
}`;

describe("server components leave a trace", () => {
  it("tells apart two uses of the same server component", () => {
    const { Shell, Page } = load(SHELL_PAGE, ["Shell", "Page"]);
    draw(serverRender(React.createElement(Page), new Set([Shell, Page])));
    expect(chainOf("#one")).toEqual(["Shell@8"]);
    expect(chainOf("#two")).toEqual(["Shell@11"]);
  });

  it("loses those uses without the pass-on: the gap it closes", () => {
    const { Shell, Page } = load(SHELL_PAGE, ["Shell", "Page"], false);
    draw(serverRender(React.createElement(Page), new Set([Shell, Page])));
    expect(chainOf("#one")).toEqual([]);
  });

  it("carries the use through a client component the server component returns", () => {
    const { ClientBox } = load(
      `
"use client";
function ClientBox({ children }) {
  return <section>{children}</section>;
}`,
      ["ClientBox"],
    );
    // The server file reaches the client component the way an import would.
    (globalThis as Record<string, unknown>).__ClientBox = ClientBox;
    const { Panel, Page } = load(
      `
const ClientBox = globalThis.__ClientBox;
function Panel({ children }) {
  return <ClientBox title="x">{children}</ClientBox>;
}
function Page() {
  return (
    <Panel>
      <i id="in">x</i>
    </Panel>
  );
}`,
      ["Panel", "Page"],
    );
    draw(serverRender(React.createElement(Page), new Set([Panel, Page])));
    // Innermost first: the ClientBox use inside Panel, then Panel's use in Page.
    expect(chainOf("#in")).toEqual(["ClientBox@4", "Panel@8"]);
  });

  it("joins the uses of server components nested in each other, innermost first", () => {
    const { Inner, Outer, Page } = load(
      `
function Inner({ children }) {
  return <p>{children}</p>;
}
function Outer({ children }) {
  return <Inner>{children}</Inner>;
}
function Page() {
  return (
    <Outer>
      <u id="deep">d</u>
    </Outer>
  );
}`,
      ["Inner", "Outer", "Page"],
    );
    draw(serverRender(React.createElement(Page), new Set([Inner, Outer, Page])));
    expect(chainOf("#deep")).toEqual(["Inner@6", "Outer@10"]);
  });

  it("marks every element of a fragment, and both sides of a condition", () => {
    const { Pair, Either, Page } = load(
      `
function Pair() {
  return (
    <>
      <span id="a">a</span>
      <span id="b">b</span>
    </>
  );
}
function Either({ wide }) {
  return wide ? <div id="wide">w</div> : <div id="narrow">n</div>;
}
function Page() {
  return (
    <div>
      <Pair />
      <Either wide />
      <Either />
    </div>
  );
}`,
      ["Pair", "Either", "Page"],
    );
    draw(serverRender(React.createElement(Page), new Set([Pair, Either, Page])));
    expect([chainOf("#a"), chainOf("#b")]).toEqual([["Pair@16"], ["Pair@16"]]);
    expect([chainOf("#wide"), chainOf("#narrow")]).toEqual([["Either@17"], ["Either@18"]]);
  });
});
