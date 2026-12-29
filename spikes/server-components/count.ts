// Server-component spike, step 1: how much of an app's screen code runs only on the server?
// Read only. Follows imports from Next's entry files (page, layout, template, not-found,
// default, loading) and stops at each "use client" file, because everything a client file
// imports runs in the browser too. Then, for every component use written in server code,
// finds which component the tag refers to and whether that one runs on the server (its use
// is then invisible in the browser, D-027) or is a client component (visible).
//
// Usage, from the repo root: node --import tsx spikes/server-components/count.ts <app folder>
import fs from "node:fs";
import path from "node:path";
import { parseSync, traverse, types as t } from "@babel/core";

const appDir = path.resolve(process.argv[2] ?? ".");
const srcDir = path.join(appDir, "src");
const ENTRY = /^(page|layout|template|not-found|default|loading)\.tsx$/;

const files = new Map<string, { client: boolean; imports: Map<string, string>; uses: Array<{ tag: string; local: string }> }>();

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const full = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === "__tests__" || d.name === "node_modules" ? [] : walk(full);
    return /\.(ts|tsx)$/.test(d.name) && !/\.test\.tsx?$/.test(d.name) ? [full] : [];
  });
}

function resolve(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(srcDir, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return null; // a package
  for (const c of [base, `${base}.tsx`, `${base}.ts`, path.join(base, "index.tsx"), path.join(base, "index.ts")]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

for (const file of walk(srcDir)) {
  const code = fs.readFileSync(file, "utf8");
  const ast = parseSync(code, { filename: file, babelrc: false, configFile: false, parserOpts: { plugins: ["jsx", "typescript"] } });
  if (!ast) continue;
  const client = ast.program.directives.some((d) => d.value.value === "use client");
  const imports = new Map<string, string>(); // local name -> source ("pkg:name" for packages)
  const targets: string[] = [];
  const uses: Array<{ tag: string; local: string }> = [];
  traverse(ast, {
    ImportDeclaration(p) {
      const src = p.node.source.value;
      const resolved = resolve(file, src);
      if (resolved) targets.push(resolved);
      for (const s of p.node.specifiers) imports.set(s.local.name, resolved ?? `pkg:${src}`);
    },
    ExportNamedDeclaration(p) {
      const r = p.node.source && resolve(file, p.node.source.value);
      if (r) targets.push(r);
    },
    ExportAllDeclaration(p) {
      const r = resolve(file, p.node.source.value);
      if (r) targets.push(r);
    },
    JSXOpeningElement(p) {
      const n = p.node.name;
      const local = t.isJSXIdentifier(n) ? n.name : t.isJSXMemberExpression(n) ? (function first(x: t.JSXMemberExpression["object"]): string { return t.isJSXIdentifier(x) ? x.name : first(x.object); })(n.object) : "";
      if (!local || /^[a-z]/.test(local) && t.isJSXIdentifier(n)) return; // an element, not a component
      if (local === "Fragment" || local.endsWith("Fragment")) return;
      uses.push({ tag: t.isJSXIdentifier(n) ? n.name : `${local}.…`, local });
    },
  });
  files.set(file, { client, imports, uses });
  (files.get(file) as unknown as { targets: string[] }).targets = targets;
}
const targetsOf = (f: string) => (files.get(f) as unknown as { targets: string[] }).targets;

// Server side: from the entry files, through imports, stopping at client files.
const server = new Set<string>();
const stack = [...files.keys()].filter((f) => f.includes(`${path.sep}app${path.sep}`) && ENTRY.test(path.basename(f)) && !files.get(f)!.client);
while (stack.length) {
  const f = stack.pop()!;
  if (server.has(f) || !files.has(f) || files.get(f)!.client) continue;
  server.add(f);
  stack.push(...targetsOf(f));
}
// Browser side: every client file and everything it imports.
const browser = new Set<string>();
const stack2 = [...files.keys()].filter((f) => files.get(f)!.client);
while (stack2.length) {
  const f = stack2.pop()!;
  if (browser.has(f) || !files.has(f)) continue;
  browser.add(f);
  stack2.push(...targetsOf(f));
}

const tsx = [...files.keys()].filter((f) => f.endsWith(".tsx"));
const serverOnly = tsx.filter((f) => server.has(f) && !browser.has(f));
const both = tsx.filter((f) => server.has(f) && browser.has(f));

// Each component use written in server code: where does its component run?
const verdict = { visible: 0, invisibleLocal: 0, invisibleServerFile: 0, packageComponent: 0 };
const invisibleExamples: string[] = [];
const packages = new Map<string, number>();
for (const f of server) {
  const info = files.get(f)!;
  for (const u of info.uses) {
    const from = info.imports.get(u.local);
    const rel = path.relative(appDir, f).split(path.sep).join("/");
    if (from === undefined) {
      verdict.invisibleLocal++; // defined in this server file
      if (invisibleExamples.length < 12) invisibleExamples.push(`${rel}: <${u.tag}> (defined in the same file)`);
    } else if (from.startsWith("pkg:")) {
      verdict.packageComponent++;
      packages.set(from.slice(4), (packages.get(from.slice(4)) ?? 0) + 1);
    } else if (files.get(from)?.client) verdict.visible++;
    else {
      verdict.invisibleServerFile++;
      if (invisibleExamples.length < 12) invisibleExamples.push(`${rel}: <${u.tag}> from ${path.relative(appDir, from).split(path.sep).join("/")}`);
    }
  }
}
const browserUses = tsx.filter((f) => browser.has(f)).reduce((n, f) => n + files.get(f)!.uses.length, 0);

console.log(JSON.stringify({
  tsxFiles: tsx.length,
  useClientFiles: tsx.filter((f) => files.get(f)!.client).length,
  runInBrowser: tsx.filter((f) => browser.has(f)).length,
  serverOnly: serverOnly.length,
  bothSides: both.length,
  neitherReached: tsx.filter((f) => !server.has(f) && !browser.has(f)).length,
  componentUsesInBrowserCode: browserUses,
  componentUsesInServerCode: verdict,
  packagesUsedInServerCode: Object.fromEntries([...packages].sort((a, b) => b[1] - a[1]).slice(0, 8)),
  serverOnlyFiles: serverOnly.map((f) => path.relative(appDir, f).split(path.sep).join("/")),
  invisibleExamples,
}, null, 1));
