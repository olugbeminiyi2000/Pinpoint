import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { marked, type Token, type Tokens } from "marked";
import { learningCards } from "./cards";
import { readLayer, readRoles, type Layer } from "./layers";
import { page, type Section } from "./page";
import { renderDoc } from "./render";

// npm run docs: docs/*.md and the learning cards -> docs/site/index.html (D-022).

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const docsDir = path.join(root, "docs");
const read = (file: string): string => fs.readFileSync(file, "utf8");

// Which markdown file becomes which section, named as the docs link to them.
const layerFiles = fs.readdirSync(docsDir).filter((name) => /^\d{2}-.+\.md$/.test(name)).sort();
// The how-tos for each real account the suite ran on (step 15), in the order they were run.
const accountFiles = ["neon.md", "tidb.md", "atlas.md", "neon-storage.md"];
const docs = new Map<string, string>([
  ["README.md", "overview"],
  ["adding-to-your-app.md", "start"],
  ...layerFiles.map((name): [string, string] => [name, `layer-${Number(name.slice(0, 2))}`]),
  ["running.md", "running"],
  ...accountFiles.map((name): [string, string] => [`accounts/${name}`, `account-${name.replace(/\.md$/, "")}`]),
  ["spikes.md", "spikes"],
  ["../learning-log.md", "ideas"],
]);

// The overview: its drawing and layer table become the picture at the top, so they are
// left out of its text, which would otherwise say the same thing twice.
const readme = read(path.join(docsDir, "README.md"));
const readmeTokens = marked.lexer(readme);
const drawing = readmeTokens.find((t): t is Tokens.Code => t.type === "code");
const table = readmeTokens.find((t): t is Tokens.Table => t.type === "table");
if (!drawing || !table) throw new Error("docs/README.md needs its layer drawing and layer table.");
const roles = readRoles(drawing.text);
const layers: Layer[] = table.rows.map((row) => readLayer(row.map((cell) => cell.text), roles));
// The heading "The layers" goes too: the picture takes its place and its anchor, so links to it still land.
// renderDoc reads the markdown again, so tokens are matched by their text, not identity.
const isPicture = (token: Token): boolean =>
  token.raw === drawing.raw || token.raw === table.raw || (token.type === "heading" && token.text === "The layers");

const sections: Section[] = [];
const overview = renderDoc(readme, "overview", docs, isPicture);
sections.push({ id: "overview", label: "Overview", ...overview });

// Putting Pinpoint in one's own app, step by step, right after the overview: where a newcomer
// starts (D-191).
const start = renderDoc(read(path.join(docsDir, "adding-to-your-app.md")), "start", docs);
sections.push({ id: "start", label: start.headings.find((h) => h.depth === 1)?.text ?? "Adding Pinpoint to your app", ...start });

for (const name of layerFiles) {
  const id = docs.get(name)!;
  const rendered = renderDoc(read(path.join(docsDir, name)), id, docs);
  const title = rendered.headings.find((h) => h.depth === 1)?.text ?? name;
  sections.push({ id, label: title, ...rendered });
}

// Running a Pinpoint of one's own, after the layers that make it (D-139).
const running = renderDoc(read(path.join(docsDir, "running.md")), "running", docs);
sections.push({ id: "running", label: running.headings.find((h) => h.depth === 1)?.text ?? "Running your own Pinpoint", ...running });

// Each real account's how-to, after the page that points to them for hosted services.
for (const name of accountFiles) {
  const id = docs.get(`accounts/${name}`)!;
  const rendered = renderDoc(read(path.join(docsDir, "accounts", name)), id, docs);
  sections.push({ id, label: rendered.headings.find((h) => h.depth === 1)?.text ?? name, ...rendered });
}

// What each spike found, after the layers it proved.
const spikes = renderDoc(read(path.join(docsDir, "spikes.md")), "spikes", docs);
sections.push({ id: "spikes", label: "Spike results", ...spikes });

// The learning cards the pages link to.
const cards = learningCards(read(path.join(root, "learning-log.md")));
const ideas = renderDoc(
  `# Ideas behind it\n\nThe learning cards these pages link to. Each explains one general idea from the ground up.\n\n${cards}`,
  "ideas",
  docs,
);
sections.push({ id: "ideas", label: "Ideas behind it", ...ideas });

const html = page({
  title: "How Pinpoint works",
  summary:
    "Pinpoint pins a reviewer's comment to an exact element of a running web app, and tells the coding agent which file and line drew it. These pages explain how, one layer at a time.",
  updated: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
  layers,
  sections,
  pageIdOf: (file) => docs.get(file),
  stackId: "overview--the-layers",
});

const outDir = path.join(docsDir, "site");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "index.html"), html);
console.log(`docs/site/index.html: ${sections.length} sections, ${layers.length} layers, ${(html.length / 1024).toFixed(0)} KB`);
