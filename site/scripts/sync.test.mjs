// node --test scripts/: the sync's decisions (sync-lib.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addMarks, linkCodes, linkWords, makeLinker, readCards, readLayerRows, readRoles } from "./sync-lib.mjs";

const page = (slug, title) => ({ slug, title });
const bySource = new Map([
  ["docs/running.md", page("guides/running", "Running your own Pinpoint")],
  ["docs/running.md#every-setting", page("reference/settings", "Every setting")],
  ["docs/05-server.md", page("how-it-works/server", "Layer 5: the server")],
  ["docs/accounts/neon.md", page("guides/accounts/neon", "Neon")],
  ["learning-log.md", page("how-it-works/ideas", "Ideas behind it")],
  ["learning-log.md#l-012", page("how-it-works/ideas/l-012", "Fingerprints")],
]);
const relink = makeLinker(bySource);

test("a link to a doc lands on its page, keeping the heading", () => {
  assert.equal(relink("see [layer 5](05-server.md#4-how-it-works)", "docs/README.md"), "see [layer 5](/how-it-works/server/#4-how-it-works)");
});

test("a link to a heading of a split file lands on the page that now holds it", () => {
  const docker = page("local/docker", "With Docker");
  const split = makeLinker(bySource, new Map([
    ["docs/running.md#with-docker-one-image", { page: docker, hash: "" }],
    ["docs/running.md#the-health-check", { page: docker, hash: "the-health-check" }],
  ]));
  assert.equal(split("[Docker](running.md#with-docker-one-image)", "docs/README.md"), "[Docker](/local/docker/)");
  assert.equal(split("[check](running.md#the-health-check)", "docs/README.md"), "[check](/local/docker/#the-health-check)");
  assert.equal(split("[run](running.md)", "docs/README.md"), "[run](/guides/running/)");
});

test("a link whose words are only a file name reads as the page's title", () => {
  assert.equal(relink("[running.md](running.md)", "docs/README.md"), "[Running your own Pinpoint](/guides/running/)");
  assert.equal(relink("[`running.md`](running.md)", "docs/README.md"), "[Running your own Pinpoint](/guides/running/)");
});

test("a link from a folder below finds its page", () => {
  assert.equal(relink("[back](../running.md)", "docs/accounts/neon.md"), "[back](/guides/running/)");
  assert.equal(relink("[Neon](accounts/neon.md)", "docs/running.md"), "[Neon](/guides/accounts/neon/)");
});

test("the settings, moved to their own page, are still found", () => {
  assert.equal(relink("[all](running.md#every-setting)", "docs/README.md"), "[all](/reference/settings/)");
  assert.equal(relink("[it](running.md#pinpoint_mode)", "docs/README.md"), "[it](/reference/settings/#pinpoint_mode)");
});

test("a card's heading lands on the card's page; the whole log on the cards' contents", () => {
  assert.equal(relink("[L-012](../learning-log.md#l-012-fingerprints)", "docs/02-manifest.md"), "[L-012](/how-it-works/ideas/l-012/)");
  assert.equal(relink("[../learning-log.md](../learning-log.md)", "docs/README.md"), "[Ideas behind it](/how-it-works/ideas/)");
});

test("a file not on the site keeps its name as code and loses the link", () => {
  assert.equal(relink("in [../design.md](../design.md)", "docs/README.md"), "in `design.md`");
  assert.equal(relink("the [design](../design.md#4-3)", "docs/README.md"), "the design");
});

test("web links, links within a page and pictures are left alone", () => {
  for (const md of ["[Neon](https://neon.tech)", "[above](#part-1)", "![a picture](shot.png)"]) {
    assert.equal(relink(md, "docs/README.md"), md);
  }
});

test("cards are the L- headings outside code fences, without the template's L-000", () => {
  const log = [
    "# Learning log",
    "## Card template",
    "```",
    "## L-005: An example card, inside a fence",
    "```",
    "## L-000: Name of the idea",
    "x",
    "## L-001: Elements",
    "One.",
    "### A part of it",
    "## Index",
    "not a card",
    "## L-002: Builds",
    "Two.",
  ].join("\n");
  const cards = readCards(log);
  assert.deepEqual(cards.map((c) => [c.number, c.name]), [["001", "Elements"], ["002", "Builds"]]);
  assert.equal(cards[0].lines.join("\n").trim(), "One.\n### A part of it");
});

test("a layer's role is its drawing's words, without the drawing's arrows", () => {
  const drawing = [
    "  [1] build plugin ........ stamps a short id on every element",
    "        |                    and writes down where each id came from",
    "        v",
    "  [2] manifest ............ the private list",
    "        |",
  ].join("\n");
  const roles = readRoles(drawing);
  assert.equal(roles.get(1), "stamps a short id on every element and writes down where each id came from");
  assert.equal(roles.get(2), "the private list");
});

test("the layer table gives number, name, page file and status", () => {
  const table = "| # | Layer | Page | Status |\n|---|---|---|---|\n| 1 | Build plugin | [01-build-plugin.md](01-build-plugin.md) | Built (M1) |\n| 2 | Manifest | none yet | Designed |";
  assert.deepEqual(readLayerRows(table), [
    { number: 1, name: "Build plugin", file: "01-build-plugin.md", status: "Built (M1)" },
    { number: 2, name: "Manifest", file: null, status: "Designed" },
  ]);
});

// The codes: marks where each is written out, links where each is used (D-194).
const design = addMarks(
  [
    "## 4. The plugin",
    "### 4.3 How ids are made",
    "| A9 | Walk the page | cost |",
    "## 17. Rules",
    "",
    "8. **Keys are stored hashed.**",
    "## 9. The server",
    "## 21. Build order",
    "",
    "1. **A step, not a rule.**",
    "| M3 Production (**done**) | Sign-in |",
    "| R2 | React changes its hidden fiber property | fall back |",
    "```",
    "## 5. Inside a fence",
    "```",
  ].join("\n"),
  "design.md",
);
const decisions = addMarks("## D-000: Short title\n\n## D-115 (26 Dec 2026): Review builds", "design-changes.md");
const tuning = addMarks("| # | What | Kind |\n|---|---|---|\n| T-16 | A tooltip | Fixed |", "docs/m5-tuning.md");
const at = (self) => ({
  self,
  marks: new Map([
    ["how-it-works/design", design.ids],
    ["how-it-works/decisions", decisions.ids],
    ["how-it-works/tuning", tuning.ids],
  ]),
  cards: new Set(["012"]),
  file: (name) => (/design\.md$/.test(name) && !/changes/.test(name) ? { slug: "how-it-works/design" } : null),
});

test("marks go where each code is written out, never inside a fence or on the template", () => {
  assert.deepEqual([...design.ids].sort(), ["a9", "m3", "r2", "s17", "s17-8", "s21", "s4", "s4-3", "s9"]);
  assert.match(design.md, /^### <span class="pp-at" id="s4-3"><\/span>4\.3 How ids are made$/m);
  assert.match(design.md, /^8\. <span class="pp-at" id="s17-8"><\/span>\*\*Keys/m);
  assert.deepEqual([...decisions.ids], ["d-115"]);
  assert.deepEqual([...tuning.ids], ["t-16"]);
});

test("a decision, a milestone, a card and a tuning row link to where they are written out", () => {
  assert.equal(
    linkCodes("Built in M3 (D-115, L-012, T-16).", at("guides/running")),
    "Built in [M3](/how-it-works/design/#m3) ([D-115](/how-it-works/decisions/#d-115), [L-012](/how-it-works/ideas/l-012/), [T-16](/how-it-works/tuning/#t-16)).",
  );
});

test("a code with nothing written out for it stays as it is", () => {
  assert.equal(linkCodes("D-116, M5, L-013, T-17 and A10", at("guides/running")), "D-116, M5, L-013, T-17 and A10");
});

test("on its own page a code links within the page", () => {
  assert.equal(linkCodes("as D-115 said", at("how-it-works/decisions")), "as [D-115](#d-115) said");
});

test("Cloudflare's R2 is a product, not risk R2; S3 is a spike only beside the word", () => {
  assert.equal(linkCodes("risk R2, or Cloudflare R2", at("x")), "risk [R2](/how-it-works/design/#r2), or Cloudflare R2");
  assert.equal(linkCodes("Amazon S3", at("x")), "Amazon S3");
  assert.equal(linkCodes("S3 the picture spike", at("x")), "[S3](/how-it-works/spikes/#pictures) the picture spike");
  assert.equal(linkCodes("S1 found", at("x")), "[S1](/how-it-works/spikes/#stamping) found");
});

test("section numbers after design.md link to the sections, the codes beside them to theirs", () => {
  assert.equal(
    linkCodes("design.md 4.3, 17 (A9), 21; D-115", at("x")),
    "[design.md](/how-it-works/design/) [4.3](/how-it-works/design/#s4-3), [17](/how-it-works/design/#s17) ([A9](/how-it-works/design/#a9)), [21](/how-it-works/design/#s21); [D-115](/how-it-works/decisions/#d-115)",
  );
  assert.equal(
    linkCodes("[The design](/how-it-works/design/) sections 4.3 to 21", at("x")),
    "[The design](/how-it-works/design/) sections [4.3](/how-it-works/design/#s4-3) to [21](/how-it-works/design/#s21)",
  );
  assert.equal(linkCodes("rule 17.8", at("x")), "rule [17.8](/how-it-works/design/#s17-8)");
});

test("a number inside a code's brackets is not a section", () => {
  assert.equal(
    linkCodes("design.md 4.3 (M3 step 9)", at("x")),
    "[design.md](/how-it-works/design/) [4.3](/how-it-works/design/#s4-3) ([M3](/how-it-works/design/#m3) step 9)",
  );
});

test("a version or a ratio is not a section", () => {
  assert.equal(linkCodes("as said (4.3, 4.3.1)", at("how-it-works/design")), "as said ([4.3](#s4-3), 4.3.1)");
  assert.equal(linkCodes("on a copy (4.3 stage 9)", at("how-it-works/design")), "on a copy ([4.3](#s4-3) stage 9)");
  assert.equal(linkCodes("design.md 4.3.1 and design.md 4.3:1", at("x")), "[design.md](/how-it-works/design/) 4.3.1 and [design.md](/how-it-works/design/) 4.3:1");
});

test("on the design's own page, (4.3) and section 17 link too; elsewhere they are left alone", () => {
  assert.equal(linkCodes("as said (4.3) and in section 17", at("how-it-works/design")), "as said ([4.3](#s4-3)) and in section [17](#s17)");
  assert.equal(linkCodes("as said (4.3) and in section 17", at("guides/running")), "as said (4.3) and in section 17");
});

test("headings, code and links keep their codes as they are", () => {
  const md = "## Built in M3\n\n`D-115` and [D-115](/elsewhere/)\n\n```\nM3 D-115\n```";
  assert.equal(linkCodes(md, at("x")), md);
});

test("a short form links to its entry the first time a page uses it, plurals too", () => {
  assert.equal(
    linkWords("The API and its APIs; SQLite is not SQL, but SQL is.", ["API", "SQL"], "x"),
    "The [API](/reference/words/#w-api) and its APIs; SQLite is not [SQL](/reference/words/#w-sql), but SQL is.",
  );
  assert.equal(linkWords("MCPs first", ["MCP"], "x"), "[MCPs](/reference/words/#w-mcp) first");
  assert.equal(linkWords("VS Code", ["VS Code"], "x"), "[VS Code](/reference/words/#w-vs-code)");
});

test("short forms are not linked on the words page, in headings or in code", () => {
  assert.equal(linkWords("The API", ["API"], "reference/words"), "The API");
  assert.equal(linkWords("## The API\n`API` then API", ["API"], "x"), "## The API\n`API` then [API](/reference/words/#w-api)");
});
