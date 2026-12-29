// Where a comment's places are in today's code, against a real git repository made for each test
// (design.md 14.4, D-082).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { examplePlace } from "@pinpointjs/shared/testing";
import { afterEach, describe, expect, it } from "vitest";
import { todayPlaces } from "../today-places";

let made: string[] = [];
afterEach(() => {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
  made = [];
});

// A repository whose app lives in apps/shop, as the sample app sits inside Pinpoint's.
function repo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-line-map-"));
  made.push(root);
  const app = path.join(root, "apps", "shop");
  fs.mkdirSync(path.join(app, "src"), { recursive: true });
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@localhost", "-c", "commit.gpgsign=false", ...args], { cwd: root, encoding: "utf8" }).trim();
  git("init", "-q");
  const write = (file: string, lines: string[]) => fs.writeFileSync(path.join(app, file), lines.join("\n") + "\n");
  const commit = () => {
    git("add", "-A");
    git("commit", "-q", "-m", "x");
    return git("rev-parse", "HEAD");
  };
  return { root, app, git, write, commit };
}

const CARD = ["export function Card() {", "  return (", "    <section>", "      <h2>Revenue</h2>", "      <p>$12,480</p>", "    </section>", "  );", "}"];
const p = (line: number) => examplePlace("src/card.tsx", line, { tag: "p" });

describe("today's line", () => {
  it("unchanged code: the same line", async () => {
    const r = repo();
    r.write("src/card.tsx", CARD);
    const commit = r.commit();
    const today = await todayPlaces(r.app, commit, [p(5)]);
    expect(today(p(5))).toEqual({ kind: "moved", file: "src/card.tsx", line: 5 });
  });

  it("lines added above, committed or not: moved down by as many", async () => {
    const r = repo();
    r.write("src/card.tsx", CARD);
    const commit = r.commit();
    r.write("src/card.tsx", ['import { x } from "./x";', "", ...CARD.slice(0, 4), "      <span>new</span>", ...CARD.slice(4)]);
    const today = await todayPlaces(r.app, commit, [p(5)]);
    expect(today(p(5))).toEqual({ kind: "moved", file: "src/card.tsx", line: 8 });
  });

  it("the line itself edited: a change, at its line", async () => {
    const r = repo();
    r.write("src/card.tsx", CARD);
    const commit = r.commit();
    r.write("src/card.tsx", [...CARD.slice(0, 4), '      <p className="big">$12,480</p>', ...CARD.slice(5)]);
    const today = await todayPlaces(r.app, commit, [p(5)]);
    expect(today(p(5))).toEqual({ kind: "changed", file: "src/card.tsx", line: 5 });
  });

  it("the line removed and its tag gone from near it: a change, with the line just before where it was", async () => {
    const r = repo();
    r.write("src/card.tsx", CARD);
    const commit = r.commit();
    r.write("src/card.tsx", [...CARD.slice(0, 4), ...CARD.slice(5)]);
    const today = await todayPlaces(r.app, commit, [p(5)]);
    expect(today(p(5))).toEqual({ kind: "changed", file: "src/card.tsx", line: 4 });
  });

  it("a renamed file: its new name and line", async () => {
    const r = repo();
    r.write("src/card.tsx", CARD);
    const commit = r.commit();
    r.git("mv", "apps/shop/src/card.tsx", "apps/shop/src/revenue-card.tsx");
    r.write("src/revenue-card.tsx", ["// The revenue card.", ...CARD]);
    const today = await todayPlaces(r.app, commit, [p(5)]);
    expect(today(p(5))).toEqual({ kind: "moved", file: "src/revenue-card.tsx", line: 6 });
  });

  it("a deleted file: gone", async () => {
    const r = repo();
    r.write("src/card.tsx", CARD);
    const commit = r.commit();
    fs.rmSync(path.join(r.app, "src", "card.tsx"));
    const today = await todayPlaces(r.app, commit, [p(5)]);
    expect(today(p(5))).toEqual({ kind: "gone" });
  });

  // A local comment's line is the working copy's when it was made (design.md 15): here two lines
  // were already added, not committed, when the comment said line 7. The diff from the commit
  // would move it by those two again; the tag check finds it where it is.
  it("a local comment made on changes not yet committed: the tag check corrects the diff", async () => {
    const r = repo();
    r.write("src/card.tsx", CARD);
    const commit = r.commit();
    r.write("src/card.tsx", ["// one", "// two", ...CARD]);
    const today = await todayPlaces(r.app, commit, [p(7)]);
    expect(today(p(7))).toEqual({ kind: "moved", file: "src/card.tsx", line: 7 });
  });

  it("a commit this repository does not have: the tag alone, and nothing for a place without one", async () => {
    const r = repo();
    r.write("src/card.tsx", ["// one", ...CARD]);
    r.commit();
    const unknown = "0123456789abcdef0123456789abcdef01234567";
    const untagged = examplePlace("src/card.tsx", 5);
    const today = await todayPlaces(r.app, unknown, [p(5), untagged]);
    expect(today(p(5))).toEqual({ kind: "moved", file: "src/card.tsx", line: 6 });
    expect(today(untagged)).toBeNull();
  });

  it("no commit at all works the same way", async () => {
    const r = repo();
    r.write("src/card.tsx", CARD);
    r.commit();
    const today = await todayPlaces(r.app, null, [p(5)]);
    expect(today(p(5))).toEqual({ kind: "moved", file: "src/card.tsx", line: 5 });
  });

  it("a place with no tag of its own is checked against the components that made the part", async () => {
    const r = repo();
    r.write("src/page.tsx", ["export function Page() {", "  return (", "    <main>", "      <Card />", "    </main>", "  );", "}"]);
    r.commit();
    r.write("src/page.tsx", ["// a", "// b", "export function Page() {", "  return (", "    <main>", "      <Card />", "    </main>", "  );", "}"]);
    const used = examplePlace("src/page.tsx", 4);
    expect((await todayPlaces(r.app, null, [used]))(used)).toBeNull();
    expect((await todayPlaces(r.app, null, [used], { madeBy: ["Card", "Page"] }))(used)).toEqual({ kind: "moved", file: "src/page.tsx", line: 6 });
  });

  it("places with no tag of their own, along one chain, each keep their own line when it opens a component (T-22, D-188)", async () => {
    const r = repo();
    const page = ["export function StockPage() {", "  return (", "    <Refreshing busy>", "      <SwipePages page={1}>", "        <ul>", "          {rows.map((item) => <StockRow key={item.key} />)}", "        </ul>", "      </SwipePages>", "    </Refreshing>", "  );", "}"];
    r.write("src/stock.tsx", page);
    const commit = r.commit();
    r.write("src/stock.tsx", ["// a", "// b", ...page]);
    const places = [examplePlace("src/stock.tsx", 6), examplePlace("src/stock.tsx", 4), examplePlace("src/stock.tsx", 3)];
    const today = await todayPlaces(r.app, commit, places, { madeBy: ["StockRow", "StockPage"] });
    expect(places.map((place) => today(place))).toEqual([8, 6, 5].map((line) => ({ kind: "moved", file: "src/stock.tsx", line })));
  });

  it("several places in several files, each its own", async () => {
    const r = repo();
    r.write("src/card.tsx", CARD);
    r.write("src/page.tsx", ["export function Page() {", "  return <Card />;", "}"]);
    const commit = r.commit();
    r.write("src/page.tsx", ['import { Card } from "./card";', "", "export function Page() {", "  return <Card />;", "}"]);
    const card = examplePlace("src/page.tsx", 2, { tag: "Card" });
    const today = await todayPlaces(r.app, commit, [p(5), card]);
    expect(today(p(5))).toEqual({ kind: "moved", file: "src/card.tsx", line: 5 });
    expect(today(card)).toEqual({ kind: "moved", file: "src/page.tsx", line: 4 });
  });

  it("never reads outside the app's folder", async () => {
    const r = repo();
    fs.writeFileSync(path.join(r.root, "secret.tsx"), "<p>secret</p>\n");
    r.write("src/card.tsx", CARD);
    const commit = r.commit();
    const outside = examplePlace("../../secret.tsx", 1, { tag: "p" });
    const today = await todayPlaces(r.app, commit, [outside]);
    expect(today(outside)).toBeNull();
  });
});
