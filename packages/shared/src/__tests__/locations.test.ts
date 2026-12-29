import { describe, expect, it } from "vitest";
import type { Location } from "../comment/code-location-schema";
import { inFolders, leadingLocation } from "../location/leading-location";
import { readableLocations } from "../location/readable-locations";
import { anchorFileCodes, manifestLocations, type PieceLookup } from "../location/manifest-locations";
import { parseOpaqueId } from "../capture/element-id";
import type { Piece } from "../manifest/manifest-schemas";
import { exampleAnchor } from "../testing/examples";

const SHARED = ["src/components", "src/lib"];

const at = (file: string, shared: boolean): Location => ({ id: `${file}:1:0`, file, line: 1, col: 0, tag: null, component: null, shared });

describe("shared folders", () => {
  it("holds files inside the folder only, not a folder that starts with the same name", () => {
    expect(inFolders("src/components/card.tsx", SHARED)).toBe(true);
    expect(inFolders("src/components-old/card.tsx", SHARED)).toBe(false);
    expect(inFolders("src/app/page.tsx", SHARED)).toBe(false);
    expect(inFolders("src/lib/money.ts", ["src/lib/"])).toBe(true);
  });
});

describe("the leading location (4.5)", () => {
  it("skips the shared component to the nearest place outside the shared folders", () => {
    const drawn = at("src/components/card.tsx", true);
    const uses = [at("src/components/figure-card.tsx", true), at("src/dashboard/components/sales-figures.tsx", false), at("src/app/page.tsx", false)];
    expect(leadingLocation(drawn, uses)?.file).toBe("src/dashboard/components/sales-figures.tsx");
  });

  it("leads with the element itself when it is written outside the shared folders", () => {
    expect(leadingLocation(at("src/app/page.tsx", false), [at("src/app/layout.tsx", false)])?.file).toBe("src/app/page.tsx");
  });

  it("falls back to the element itself when every place is shared", () => {
    expect(leadingLocation(at("src/components/card.tsx", true), [at("src/components/x.tsx", true)])?.file).toBe("src/components/card.tsx");
    expect(leadingLocation(null, [])).toBeNull();
  });
});

describe("readable locations (local development mode)", () => {
  it("turns each readable id into its place, leading outside the shared folders", () => {
    const location = readableLocations(exampleAnchor(), "p", SHARED)!;
    expect(location.source).toBe("readable");
    expect(location.drawn_at).toMatchObject({ file: "src/components/figure-card.tsx", line: 14, col: 6, tag: "p", shared: true });
    expect(location.used_at.map((place) => place.file)).toEqual(["src/dashboard/components/sales-figures.tsx", "src/app/page.tsx"]);
    expect(location.leading?.file).toBe("src/dashboard/components/sales-figures.tsx");
    expect(location.fiber_found).toBe(true);
  });

  it("does not repeat a library element's own place as a use (D-049)", () => {
    // A menu item drawn by a library carries the id of where the app used it; the chain holds it too.
    const anchor = exampleAnchor({ pp_id: "src/shell/components/account-menu.tsx:25:12", usage_chain: ["src/shell/components/account-menu.tsx:25:12", "src/shell/components/top-bar.tsx:9:4"] });
    const location = readableLocations(anchor, "div", SHARED)!;
    expect(location.drawn_at?.file).toBe("src/shell/components/account-menu.tsx");
    expect(location.used_at.map((place) => `${place.file}:${place.line}`)).toEqual(["src/shell/components/top-bar.tsx:9"]);
    expect(location.leading).toMatchObject({ file: "src/shell/components/account-menu.tsx", line: 25 });
  });

  it("gives null for a stamped build's opaque ids, which need the manifest", () => {
    expect(readableLocations(exampleAnchor({ pp_id: "k3x9m2pq7", usage_chain: [] }), "p", SHARED)).toBeNull();
  });
});

describe("manifest locations (a stamped build, 4.6)", () => {
  const pieces: Record<string, Pick<Piece, "file" | "elements">> = {
    h2k8w1q0: {
      file: "src/components/figure-card.tsx",
      elements: [
        { line: 10, col: 2, tag: "div", kind: "drawn", component: "FigureCard" },
        { line: 14, col: 6, tag: "p", kind: "drawn", component: "FigureCard" },
      ],
    },
    "9fz0c3m7": {
      file: "src/dashboard/components/sales-figures.tsx",
      elements: Array.from({ length: 34 }, (_, i) => ({ line: i + 1, col: 4, tag: "FigureCard", kind: "usage" as const, component: "SalesFigures" })),
    },
  };
  const lookup: PieceLookup = (code) => pieces[code] ?? null;

  it("reads an id as its file code and position, the position in base32", () => {
    expect(parseOpaqueId("h2k8w1q01")).toEqual({ code: "h2k8w1q0", position: 1 });
    expect(parseOpaqueId("9fz0c3m711")).toEqual({ code: "9fz0c3m7", position: 33 });
    expect(parseOpaqueId("src/app/page.tsx:9:4")).toBeNull();
  });

  it("turns each id into its file, line, tag and component, leading outside the shared folders", () => {
    const location = manifestLocations(exampleAnchor({ pp_id: "h2k8w1q01", usage_chain: ["9fz0c3m711"] }), lookup, SHARED)!;
    expect(location.source).toBe("manifest");
    expect(location.drawn_at).toEqual({ id: "h2k8w1q01", file: "src/components/figure-card.tsx", line: 14, col: 6, tag: "p", component: "FigureCard", shared: true });
    expect(location.used_at).toEqual([{ id: "9fz0c3m711", file: "src/dashboard/components/sales-figures.tsx", line: 34, col: 4, tag: "FigureCard", component: "SalesFigures", shared: false }]);
    expect(location.leading?.id).toBe("9fz0c3m711");
  });

  it("a library's element, which carries its own use's id, lists that place once", () => {
    const location = manifestLocations(exampleAnchor({ pp_id: "9fz0c3m70", usage_chain: ["9fz0c3m70", "9fz0c3m71"] }), lookup, SHARED)!;
    expect(location.drawn_at?.id).toBe("9fz0c3m70");
    expect(location.used_at.map((p) => p.id)).toEqual(["9fz0c3m71"]);
  });

  it("names every file code the ids hold, once", () => {
    expect(anchorFileCodes(exampleAnchor({ pp_id: "h2k8w1q01", usage_chain: ["h2k8w1q00", "9fz0c3m711"] }))).toEqual(["h2k8w1q0", "9fz0c3m7"]);
  });

  it("leaves out an id its build does not know, and is null when it knows none", () => {
    const some = manifestLocations(exampleAnchor({ pp_id: "zzzzzzzz0", usage_chain: ["h2k8w1q05", "9fz0c3m70"] }), lookup, SHARED)!;
    expect(some.drawn_at).toBeNull();
    expect(some.used_at.map((p) => p.id)).toEqual(["9fz0c3m70"]);
    expect(manifestLocations(exampleAnchor({ pp_id: "zzzzzzzz0", usage_chain: [] }), lookup, SHARED)).toBeNull();
    expect(manifestLocations(exampleAnchor(), lookup, SHARED)).toBeNull();
  });
});
