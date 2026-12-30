// npm run sync: docs/*.md and the learning cards -> the site's pages (src/content/docs) and the
// same pages as plain Markdown for coding agents (public/md). The docs are written once, in
// docs/; nothing made here is edited by hand (both folders are git-ignored).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addMarks, href, linkCodes, linkWords, makeLinker, readCards, readLayerRows, readRoles } from "./sync-lib.mjs";

// The pages link to each other from the site's root (/local/choices/). On GitHub Pages the site
// lives in a folder (/Pinpoint/, set by the deploy as PINPOINT_DOCS_BASE), so each such link gets
// the folder in front; at the root nothing changes (D-205).
const docsBase = (process.env.PINPOINT_DOCS_BASE ?? "/").replace(/\/?$/, "/");
const underBase = (md) => (docsBase === "/" ? md : md.replace(/\]\(\/(?!\/)/g, `](${docsBase}`));

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repo = path.resolve(site, "..");
const out = path.join(site, "src/content/docs");
const mdOut = path.join(site, "public/md");

const read = (rel) => fs.readFileSync(path.join(repo, rel), "utf8").replace(/\r\n/g, "\n");
const titleOf = (md) => /^# (.+)$/m.exec(md)?.[1].trim();
const dropTitle = (md) => md.replace(/^# .+\n+/m, "");

// Every page of the site: where its words come from, its address, its part of the site, its
// place in the menu. Arranged by what the reader wants (docs/m6-docs-plan.md, D-192).
const running = read("docs/running.md");
const settingsAt = running.indexOf("\n## Every setting");
if (settingsAt < 0) throw new Error('docs/running.md needs its "## Every setting" section.');

// running.md is one file in docs/, read whole on GitHub. On the site its parts go where a reader
// looks for them (D-195): how Pinpoint runs and three ways on your computer, then hosted
// services, then the hosting service a team needs. Each part starts at one of its headings.
const slugOf = (heading) => heading.toLowerCase().trim().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
const runningParts = [
  { at: null, slug: "local/choices", kind: "On your computer", title: "How Pinpoint runs", order: 1 },
  { at: "## Installed from npm", slug: "local/from-npm", kind: "On your computer", title: "Installed from npm", order: 2 },
  { at: "## From the source code", slug: "local/from-source", kind: "On your computer", title: "From the source code", order: 3 },
  { at: "## With Docker: one image", slug: "local/docker", kind: "On your computer", title: "With Docker", order: 4 },
  { at: "## On your own computer: the database you pick, beside it", slug: "local/databases", kind: "On your computer", title: "Any database, with Docker", order: 5 },
  { at: "## On hosted services", slug: "hosted/services", kind: "Hosted services", title: "A hosted database and pictures", order: 1 },
  { at: "### 3. A hosting service for the server", slug: "team/hosting", kind: "For a team", title: "A hosting service for the server", order: 2 },
];
// Where each of running.md's headings now is: "docs/running.md#with-docker-one-image" -> that page.
const runningAnchors = new Map();
const runningPages = runningParts.map((part, n) => {
  const at = (heading) => {
    const found = running.indexOf(`\n${heading}\n`);
    if (found < 0) throw new Error(`docs/running.md needs its heading "${heading}".`);
    return found + 1;
  };
  const start = part.at ? at(part.at) : 0;
  const next = runningParts[n + 1];
  const end = next ? at(next.at) : settingsAt;
  let text = running.slice(start, end);
  if (part.at) text = text.slice(part.at.length).trimStart();
  else text = dropTitle(text);
  // A part that began below a ### heading has its ### headings raised to ##.
  if (part.at?.startsWith("### ") || part.at === "## On hosted services") text = text.replace(/^### /gm, "## ");
  // A link within running.md may now point at another part.
  text = text.replace(/\]\(#/g, "](running.md#");
  const page = { from: part.at ? `docs/running.md#${slugOf(part.at.replace(/^#+ /, ""))}` : "docs/running.md", ...part, md: `# ${part.title}\n\n${text}` };
  if (part.at) runningAnchors.set(`docs/running.md#${slugOf(part.at.replace(/^#+ /, ""))}`, { page, hash: "" });
  let fence = false;
  for (const line of running.slice(start, end).split("\n").slice(part.at ? 1 : 0)) {
    if (/^```/.test(line)) fence = !fence;
    const h = !fence && /^#{2,3} (.+)$/.exec(line);
    if (h) runningAnchors.set(`docs/running.md#${slugOf(h[1])}`, { page, hash: slugOf(h[1]) });
  }
  return page;
});

const pages = [
  { from: "docs/why.md", slug: "start/why", kind: "Start here", order: 1 },
  { from: "docs/try-the-sample.md", slug: "start/sample", kind: "Start here", order: 2 },
  { from: "docs/adding-to-your-app.md", slug: "start/quickstart", kind: "Start here", title: "Quickstart: your own app", order: 3 },
  ...runningPages,
  { from: "docs/team-on-your-computer.md", slug: "local/team", kind: "On your computer", order: 6 },
  // Step by step, from your computer, on each service run on a real account (D-197).
  ...["neon", "tidb", "atlas", "neon-storage"].map((name, i) => ({
    from: `docs/hosted/${name}.md`, slug: `hosted/${name}`, kind: "Hosted services", order: i + 2,
  })),
  ...["neon", "tidb", "atlas", "neon-storage"].map((name, i) => ({
    // Each makes a free account and runs Pinpoint's own tests on it: for people improving Pinpoint.
    from: `docs/accounts/${name}.md`, slug: `improve/accounts/${name}`, kind: "Improve Pinpoint", order: i + 1,
  })),
  { from: "docs/for-a-team.md", slug: "team/overview", kind: "For a team", order: 1 },
  { from: "docs/for-reviewers.md", slug: "use/reviewers", kind: "Using it every day", order: 1 },
  { from: "docs/for-developers.md", slug: "use/developers", kind: "Using it every day", order: 2 },
  { from: "docs/inbox.md", slug: "use/inbox", kind: "Using it every day", order: 3 },
  { from: "docs/improving.md", slug: "improve/overview", kind: "Improve Pinpoint", order: 0 },
  { from: "docs/releasing.md", slug: "improve/releasing", kind: "Improve Pinpoint", order: 1 },
  { from: "docs/commands.md", slug: "reference/commands", kind: "Reference", order: 1 },
  {
    from: "docs/running.md#every-setting", slug: "reference/settings", kind: "Reference", title: "Every setting", order: 2,
    md: `# Every setting\n\nEvery setting Pinpoint's server reads. Where they are written, on your computer or on a hosting service, is in [How Pinpoint runs](running.md#where-the-settings-are-written).\n\n${running.slice(settingsAt).replace(/^\n## Every setting\n+/, "")}`,
  },
  { from: "docs/README.md", slug: "how-it-works", kind: "How it works", title: "The layers", order: 1 },
  ...fs.readdirSync(path.join(repo, "docs")).filter((n) => /^\d{2}-.+\.md$/.test(n)).sort().map((n, i) => ({
    from: `docs/${n}`, slug: `how-it-works/${n.slice(3, -3)}`, kind: "How it works", tag: `Layer ${i + 1}`, order: i + 2,
  })),
  { from: "docs/spikes.md", slug: "how-it-works/spikes", kind: "How it works", title: "What the spikes found", order: 20 },
  { from: "docs/words.md", slug: "reference/words", kind: "Reference", order: 3 },
  // Where the codes the docs cite are written out: the design (sections, milestones, risks), every
  // decision (D-nnn) and the tuning list (T-n). Each says which file of the repository it is.
  { from: "design.md", slug: "how-it-works/design", kind: "How it works", title: "The design", order: 40, file: true },
  { from: "design-changes.md", slug: "how-it-works/decisions", kind: "How it works", title: "Every decision", order: 41, file: true },
  { from: "docs/m5-tuning.md", slug: "how-it-works/tuning", kind: "How it works", title: "What a real app turned up", order: 42, file: true },
];

// The learning cards: each "## L-NNN: name" of learning-log.md becomes a page of its own, so a
// link to one lands on it.
const cards = readCards(read("learning-log.md"));
for (const card of cards) {
  pages.push({
    from: `learning-log.md#l-${card.number}`, slug: `how-it-works/ideas/l-${card.number}`,
    kind: "Idea behind it", tag: `L-${card.number}`, title: card.name, order: Number(card.number),
    md: `# ${card.name}\n\n${card.lines.join("\n").trim()}\n`,
  });
}

// The cards' own contents page, where a link to the whole log lands.
pages.push({
  from: "learning-log.md", slug: "how-it-works/ideas", kind: "How it works", title: "Ideas behind it", order: 30,
  md: `# Ideas behind it\n\nThe learning cards these pages link to. Each explains one general idea from the ground up, the way it was learned while building Pinpoint.\n\n${cards.map((c) => `- [L-${c.number}: ${c.name}](/how-it-works/ideas/l-${c.number}/)`).join("\n")}\n`,
});

// Where every link now lands.
const bySource = new Map(pages.map((p) => [p.from, p]));
const relink = makeLinker(bySource, runningAnchors);

// The layers, for the stack of plates at the top of "How it works" (as on the old docs page):
// each layer's one-line role from README's drawing, its name, page and status from its table.
// The drawing, the table and their heading leave the page's text, so nothing is said twice.
const readme = read("docs/README.md");
const drawing = /```\n([\s\S]*?)```/.exec(readme);
const tableAt = readme.indexOf("| # | Layer | Page | Status |");
if (!drawing || tableAt < 0) throw new Error("docs/README.md needs its layer drawing and layer table.");
const roles = readRoles(drawing[1]);
const tableEnd = readme.indexOf("\n\n", tableAt);
const layers = readLayerRows(readme.slice(tableAt, tableEnd)).map(({ file, ...row }) => {
  const page = file && bySource.get(`docs/${file}`);
  return { ...row, role: roles.get(row.number) ?? "", href: page ? docsBase + href(page, "").slice(1) : null };
});
fs.mkdirSync(path.join(site, "src/data"), { recursive: true });
fs.writeFileSync(path.join(site, "src/data/layers.json"), JSON.stringify(layers, null, 2));
const overview = bySource.get("docs/README.md");
overview.md = readme.slice(0, drawing.index).replace(/## The layers\n+$/, "") + "<LayerStack />\n" + readme.slice(tableEnd);
overview.mdx = 'import LayerStack from "../../components/LayerStack.astro";';
// A coding agent reads the drawing and the table, not the plates.
overview.agentMd = readme;

// People's names and the private app's words never reach the site: site/private-names.txt
// (git-ignored, one a line, on the machine that builds) lists them, and a page holding one stops the build.
const namesFile = path.join(site, "private-names.txt");
const privateNames = fs.existsSync(namesFile)
  ? fs.readFileSync(namesFile, "utf8").split(/\r?\n/).map((n) => n.trim()).filter(Boolean)
  : [];
const named = privateNames.length ? new RegExp(`\\b(${privateNames.join("|")})\\b`, "i") : null;

const yaml = (s) => JSON.stringify(s);
fs.rmSync(out, { recursive: true, force: true });
fs.rmSync(mdOut, { recursive: true, force: true });
for (const p of pages) {
  const source = p.md ?? read(p.from);
  p.title ??= titleOf(source) ?? p.slug;
}
// Each page's words with its links moved, and the marks its codes are linked to.
const marks = new Map();
for (const p of pages) {
  p.fromFile = p.from.split("#")[0];
  const note = p.file ? `In Pinpoint's repository this page is the file \`${p.fromFile}\`, which the other pages cite by name.\n\n` : "";
  const marked = addMarks(note + relink(dropTitle(p.md ?? read(p.from)), p.fromFile).trim(), p.fromFile);
  p.body = marked.md;
  marks.set(p.slug, marked.ids);
}
const cardNumbers = new Set(cards.map((c) => c.number));
const words = [...read("docs/words.md").split("\n## Short forms")[1].matchAll(/^\| ([^|]+?) \|/gm)]
  .map((m) => m[1])
  .filter((w) => !/^(Short form|-+)$/.test(w));
// A file named in the words: the page of that file beside the naming one, at the top of the
// repository, or in docs/ (README.md only beside it: the repository has its own).
const fileAt = (fromFile) => (name) => {
  const base = path.posix.dirname(fromFile);
  const tries = [path.posix.normalize(path.posix.join(base, name)), name.replace(/^(\.\.\/)+/, "")];
  if (!/README\.md$/.test(name)) tries.push(`docs/${name.replace(/^(\.\.\/|docs\/)+/, "")}`);
  for (const t of tries) if (bySource.has(t)) return bySource.get(t);
  return null;
};
const linkAll = (p, md) =>
  linkWords(linkCodes(md, { self: p.slug, marks, cards: cardNumbers, file: fileAt(p.fromFile) }), words, p.slug);
for (const p of pages) {
  const fromFile = p.fromFile;
  const body = underBase(linkAll(p, p.body));
  const front = [
    "---",
    `title: ${yaml(p.title)}`,
    `kind: ${yaml(p.kind)}`,
    ...(p.tag ? [`tag: ${yaml(p.tag)}`] : []),
    `markdown: ${yaml(`/md/${p.slug}.md`)}`,
    `sidebar:\n  order: ${p.order}`,
    "---",
  ].join("\n");
  const name = named && (named.exec(body) ?? named.exec(p.title));
  if (name) throw new Error(`${p.from} names "${name[1]}", a person or the private app: use a role, or "the real app", instead.`);
  const file = path.join(out, `${p.slug}.${p.mdx ? "mdx" : "md"}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${front}\n\n${p.mdx ? `${p.mdx}\n\n` : ""}${body}\n`);
  const md = path.join(mdOut, `${p.slug}.md`);
  fs.mkdirSync(path.dirname(md), { recursive: true });
  const agentBody = p.agentMd ? underBase(linkAll(p, relink(dropTitle(p.agentMd), fromFile).trim())) : body;
  fs.writeFileSync(md, `# ${p.title}\n\n${agentBody}\n`);
}
console.log(`site: ${pages.length} pages (${cards.length} learning cards) from docs/ and learning-log.md`);
