// @vitest-environment jsdom
// A part chosen before React has taken over the server's page still gets its chain (D-073): read
// again at sending, and waited for a moment. Uses React's own server rendering and hydrateRoot,
// the same takeover as in the browser.
import { createElement as h, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { anchorOf, anchorWhenReady, CHAIN_LOOK_MS, CHAIN_WAIT_MS, withChainNow } from "../anchor";

type Props = { children?: ReactNode; [key: string]: unknown };
const Card = ({ children }: Props) => h("section", { "data-pp": "card-section" }, children);
function FigureCard() {
  return h(Card, { "data-pp-at": "figure-card" }, h("span", { "data-pp": "figure-span", id: "figure" }, "$21,200"));
}
const app = h("div", { "data-pp": "layout-div" }, h(FigureCard, { "data-pp-at": "page-figure" }));

let roots: Root[] = [];
let hosts: HTMLElement[] = [];
afterEach(() => {
  roots.forEach((root) => root.unmount());
  hosts.forEach((host) => host.remove());
  roots = [];
  hosts = [];
});

// The page as the server sends it: finished HTML, React not yet in charge.
function serverPage(): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = renderToString(app);
  document.body.append(host);
  hosts.push(host);
  return host;
}
function takeOver(host: HTMLElement) {
  flushSync(() => {
    roots.push(hydrateRoot(host, app));
  });
}

describe("the chain of a part chosen before React takes over", () => {
  it("is missing when chosen, and read again once React has taken the same element over", () => {
    const host = serverPage();
    const chosen = document.getElementById("figure")!;
    const before = anchorOf(chosen, window);
    expect(before.fiber_found).toBe(false);
    expect(before.usage_chain).toEqual([]);
    expect(withChainNow(before, chosen)).toBe(before); // nothing to read yet

    takeOver(host);
    expect(document.getElementById("figure")).toBe(chosen); // React kept the server's element
    const after = withChainNow(before, chosen);
    expect(after).toMatchObject({ fiber_found: true, usage_chain: ["figure-card", "page-figure"], pp_id: "figure-span" });
    expect(after.owners).toEqual(expect.arrayContaining(["FigureCard"]));
  });

  it("is waited for at sending while React has not yet taken over", async () => {
    const host = serverPage();
    const chosen = document.getElementById("figure")!;
    const before = anchorOf(chosen, window);
    let looks = 0;
    const ready = await anchorWhenReady(before, chosen, async () => {
      looks++;
      if (looks === 3) takeOver(host);
    });
    expect(looks).toBe(3);
    expect(ready).toMatchObject({ fiber_found: true, usage_chain: ["figure-card", "page-figure"] });
  });

  it("is waited for at most CHAIN_WAIT_MS, then the comment goes as it is", async () => {
    serverPage();
    const chosen = document.getElementById("figure")!;
    const before = anchorOf(chosen, window);
    let waited = 0;
    const ready = await anchorWhenReady(before, chosen, async (ms) => {
      waited += ms;
    });
    expect(waited).toBe(CHAIN_WAIT_MS);
    expect(CHAIN_WAIT_MS / CHAIN_LOOK_MS).toBe(50);
    expect(ready).toEqual(before);
  });

  it("is not waited for when the part is not the app's, or has left the page", async () => {
    const plain = document.createElement("p");
    document.body.append(plain);
    hosts.push(plain);
    let looks = 0;
    const look = async () => {
      looks++;
    };
    await anchorWhenReady(anchorOf(plain, window), plain, look);
    expect(looks).toBe(0); // not stamped: no React to wait for

    const host = serverPage();
    const chosen = document.getElementById("figure")!;
    const before = anchorOf(chosen, window);
    host.remove();
    expect(await anchorWhenReady(before, chosen, look)).toEqual(before);
    expect(looks).toBe(0); // gone from the page: it can never be taken over
  });

  it("is read at once, without waiting, when React already had it", async () => {
    const host = serverPage();
    takeOver(host);
    const chosen = document.getElementById("figure")!;
    let looks = 0;
    const ready = await anchorWhenReady(anchorOf(chosen, window), chosen, async () => {
      looks++;
    });
    expect(looks).toBe(0);
    expect(ready.fiber_found).toBe(true);
  });
});
