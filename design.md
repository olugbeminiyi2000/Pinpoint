# Design

Written 8 December 2026. This file always describes the design **as it is now**. When something changes, it is changed here **and** recorded in [design-changes.md](design-changes.md) with the reason. The problem it solves is in [problem.md](problem.md).

**Working name: Pinpoint.** It is a placeholder (see D-001 in design-changes.md). Code names use the prefix `pp`.

---

## Contents

1. [Words used in this design](#1-words-used-in-this-design)
2. [The whole system at a glance](#2-the-whole-system-at-a-glance)
3. [The parts](#3-the-parts)
4. [How code locations are known: the build plugin](#4-how-code-locations-are-known-the-build-plugin)
5. [The loader](#5-the-loader)
6. [The widget: what the reviewer sees](#6-the-widget-what-the-reviewer-sees)
7. [What a comment captures](#7-what-a-comment-captures)
8. [Finding the element again](#8-finding-the-element-again)
9. [The server](#9-the-server)
10. [Data model](#10-data-model)
11. [Who may do what: sign-in and keys](#11-who-may-do-what-sign-in-and-keys)
12. [The life of a comment](#12-the-life-of-a-comment)
13. [The inbox and search](#13-the-inbox-and-search)
14. [The agent side: MCP server and the brief](#14-the-agent-side-mcp-server-and-the-brief)
15. [Local development mode](#15-local-development-mode)
16. [Plugging into the real app](#16-plugging-into-real app)
17. [Safety, privacy and performance rules](#17-safety-privacy-and-performance-rules)
18. [Technology choices](#18-technology-choices)
19. [Repository layout](#19-repository-layout)
20. [Testing](#20-testing)
21. [Build order: spikes and milestones](#21-build-order-spikes-and-milestones)
22. [Risks](#22-risks)
23. [Not in version 1](#23-not-in-version-1)
24. [Open questions](#24-open-questions)
25. [Engineering principles](#25-engineering-principles)

---

## 1. Words used in this design

Each idea has one word. These are used the same way everywhere, in code and docs.

| Word | Meaning |
|---|---|
| **Host app** | The app being reviewed. For now, the real app's frontend. |
| **Environment** | One running copy of the host app: `local` (a developer's machine), `demo` (the deployed demo), later `production`. |
| **Build** | One compiled version of the host app, named by its git **commit** (the 40-character id git gives every saved change). |
| **Element** | One box on the page that the browser draws: a card, a button, a line of text. In code it is an HTML element (`<div>`, `<button>` ...). |
| **Element id** | The short id the build plugin stamps on every element (`data-pp`). Not the same as HTML's own `id`. |
| **Usage site** | The place in the source where a component is *used*, such as `<TurnoverCard />` inside the Overview page. |
| **Drawn at** | The place in the source where the element itself is *written*, such as the `<div>` inside `card.tsx`. |
| **Manifest** | The private list, per build, that turns element ids back into file, line and component. |
| **Anchor** | Everything saved about an element so it can be found again later (section 7.2). |
| **Reviewer** | A person who leaves comments. In the beta: the user and people they invite; later perhaps the app's project manager and owner. Never clients in the beta. |
| **Developer** | A person who works on comments (the user and the team's other developer). |
| **Agent** | A coding agent (Claude Code) working on comments through the MCP server. |
| **Comment** | One piece of feedback pinned to one spot. It has a number like `APP-42`, a status and a thread. |
| **Thread** | The comment plus every reply and status change after it. |
| **Brief** | The text an agent receives for one comment: what was asked, where, what was on screen. |
| **Loader** | The tiny script always present in the host app. It does nothing unless a reviewer turns Pinpoint on. |
| **Widget** | The full commenting tool that the loader fetches only when needed. |
| **Inbox** | The web page where everyone lists, searches and opens comments. |
| **Pin** | The numbered marker shown on the page where a comment sits. |

These words are for the design, the code and the developer docs. **What a reviewer sees on screen uses everyday words** (D-068): "comment mode", not picking; "a part of the page", not an element; "choose", not select; "the blue box", not the outline. Anyone may review, so nothing on screen needs an engineer to explain it.

---

## 2. The whole system at a glance

**Standalone website installation (D-226):** register the website as a project in the self-hosted inbox, then add its generated `<script defer src="https://pinpoint.example.com/widget/install.js" data-site="shop"></script>` to the website's shared layout. The browser loader discovers the server from the script address. Reviewers sign in to the inbox and press **Start Review**. This works without source instrumentation: comments carry DOM/text anchors, page context and pictures, with a null source id and no inferred commit. `data-environment` is `demo` by default, with `local` and `production` also available. The build integration below is optional and adds exact source locations. Registering a URL alone never changes the website.

```
                 BUILD TIME (in CI, or the dev server)
  host app source ──► build plugin ──► built app, every element stamped data-pp="k3x9..."
                            │
                            └──► manifest (id → file, line, component) ──► uploaded to server

                 RUN TIME (in the reviewer's browser)
  host app page ──► loader (2-3 KB, idle) ──► reviewer turns it on ──► widget (fetched from server)
                                                                          │
           reviewer points, types ──► comment + anchor + screenshot + context ──► server

                 SERVER (our own small service)
  stores comments, screenshots, manifests, people, keys; resolves ids to code; search
        │                         │                                │
      inbox (people)        REST API (widget, CI)           MCP server (agents, runs locally)
```

The key idea: **the build plugin writes down where every element comes from, at the moment the app is built**, and keeps that list private on our server. That is what lets a comment made on the deployed, minified app point to a source file and line.

---

## 3. The parts

| Part | Where it runs | What it does |
|---|---|---|
| Build plugin | In the host app's build (CI and dev server) | Stamps element ids, records usage sites, writes the manifest |
| Loader | In the host app, every page | Stays idle; for signed-in reviewers it records recent requests, errors and clicks, and fetches the widget on demand |
| Widget | In the host app, only when turned on | Picking, comment form, pins, threads, "open at this comment" |
| Server | Our own service | API, storage, manifests, sign-in, search, serves the widget and the inbox |
| Inbox | Browser, served by the server | List, search, filter, open comments; manage people and keys |
| MCP server | On the developer's machine, beside the code | Gives agents the comments and briefs, maps old lines to today's code |
| CLI | On the developer's machine and in CI | Upload manifests, report deploys, pull comments into the comments folder (14.6), quick commands |

---

## 4. How code locations are known: the build plugin

### 4.1 Why it is needed

In local development React knows which component drew each element. In a production build the code is shrunk ("minified"): names become single letters and file information is removed. React 19 also stopped keeping the old `_debugSource` file and line information even in development. So the link from screen to code must be **written down at build time**.

### 4.2 What the plugin does to the code

The plugin reads every `.tsx` and `.jsx` file under the host app's **source folders**, a setting that defaults to `["src"]` (the real app: `src/`; D-013). It never touches `node_modules`. For each JSX tag it adds one attribute:

Element or component is decided by the JSX compiler's own rule (`getTag` in `@babel/plugin-transform-react-jsx`), not by a list of tags or a first-letter guess (D-024; `packages/build-plugin/src/stamp/classify.ts`):

- **Tags the compiler turns into text**, which become real elements: a plain name starting with a-z (`<div>`, `<my-widget>`) and a plain name that cannot be a variable (`<My-Widget>`). Add `data-pp="<id>"`. The browser keeps it on the element. A namespaced name (`<svg:rect>`) is text too, but React's JSX compiler refuses it, so it never reaches a page and is not stamped (D-041).
- **Tags the compiler turns into a reference**, which are components: every other plain name (`<TurnoverCard>`, `<Card>`, `<_Card>`, `<this>`) and every dotted name (`<motion.div>`, `<Foo.Bar>`). Add `data-pp-at="<id>"`. This records the **usage site**. React keeps it in its internal tree even if the component never passes it on to an element (section 4.4).
- **Skipped:** React's fragments, known by their import binding, not their spelling (`<Fragment>`, `<F>` after `import { Fragment as F } from "react"`, `<React.Fragment>`; a user component named `Fragment` is stamped). React allows no extra attributes on them. `<>` is not a tag to Babel. Also skipped: any tag that already has a `data-pp` written by hand.
- **The component a tag sits in** (manifest `component`): the nearest enclosing function or class whose name passes React's component-name test, `/^[A-Z]/` (`isComponentName` in the rules of hooks, `isComponentishName` in Fast Refresh). A nameless function takes the name of the variable it is stored in, through wrapping calls such as `memo` and `forwardRef`. Null when none is found.
- **Server components pass their use on** to the tags they return, as `data-pp-sc`, in files without `"use client"` (4.4, D-029).
- **Written last.** The attribute goes after every other attribute, including any `{...props}` spread, so a wrapper component passing its own use id on in `props` cannot overwrite it (D-026).
- **Proof:** a test compiles 600 seeded random tag names of every JSX shape with the real compiler and requires the same answer for each; the stamping spike's first-letter rule fails it.

Example. Source in `src/overview/components/turnover-card.tsx`, line 40:

```tsx
<Card title="Monthly turnover">
  <span className="figure">{value}</span>
</Card>
```

After the plugin (production build):

```tsx
<Card data-pp-at="h2k8w1q0zd" title="Monthly turnover">
  <span data-pp="9fz0c3m7aa" className="figure">{value}</span>
</Card>
```

### 4.3 How ids are made

An id has two parts, so that **no two ids in a build can ever be the same**, however many there are (D-016):

```
id = <file code><element number>          e.g.  h2k8w1q0 + 4  =  h2k8w1q04
```

- **File code**: 8 base32 characters (40 bits) taken from SHA-256 of the file's path from the repo root.
- **Element number**: the element's position among the stamped tags of that file, counted in source order from 0, written in base32 (1 to 3 characters). Two tags in one file can never share a position, so ids inside a file are unique by construction.
- **Unique file codes, decided before any id is written.** Two different paths can, rarely, give the same 8 characters, and a group of any size could share one. So before Next starts, the build command lists every file in the source folders (about a second for 100,000 paths) and makes the **file-code table**:
  1. Work out the code of every path.
  2. For every group of paths sharing a code, sort the group by path. The first keeps the code. Each other path takes the code of `"<path>#<n>"` with the smallest `n` (1, 2, 3 ...) that is not used by any path.
  3. Write the table to `file-codes.json`. Every worker reads it once.

  The table depends only on the list of paths, so every worker and every run gets the same answer, and a code changes only if a new path clashes with it. A file that is not in the table (made during the build) stops the build with a message naming it.
- **Checked again at the end.** The join step stops the build on any repeated id. With the rules above that cannot happen; the check is there to catch a bug in them.
- **Dev mode** keeps readable ids (`path:line:col`, section 15), which are unique by construction.
- Ids change when lines move or tags are added above. That is fine: each comment stores the build's commit, and the manifest of that commit is kept.

### 4.4 Reading the usage-site chain at run time

Every element React draws carries a hidden link to React's internal tree. The link is a property on the element whose name starts with `__reactFiber$`. Each node in that tree (a **fiber**) has:

- `return`: the parent fiber,
- `memoizedProps`: the props it was last drawn with.

To find where a picked element comes from, the widget:

1. Reads `data-pp` on the element (or on its nearest stamped parent). This is **drawn at**.
2. Finds the element's fiber, then walks `return` upward to the root.
3. Collects every `memoizedProps["data-pp-at"]` on the way. These are the **usage sites**, innermost first. The same id on several fibers in a row (a wrapper passing its props on, `memo`, `forwardRef`) is kept once.
4. Says whether it found React's tree at all (`fiberFound`), so "no uses" is never confused with "cannot see".

**Before React takes over.** A page made on the server shows before React has taken it over, seconds later on a busy machine (L-025), and until then its elements have no fiber. A part chosen in that moment is read again when the comment is sent: React keeps the server's elements when it takes over, so the chosen element has its fiber by then. If it still has none, and it is an element the app drew and still on the page, sending waits for it, a look every 100 ms up to 5 seconds, then goes as it is (D-073). Built in `anchorWhenReady` in `packages/widget/src/pick/anchor.ts`.

Built in `packages/widget/src/chain/read-chain.ts` and proven on the real app's production build by the component-chain spike (D-027): every stamped element found, pop-ups in portals included, all chains of a dashboard read in under 4 ms.

**Server components.** A component that runs only on the server has no fiber in the browser, so on its own its use sites would be missing (D-027). The build plugin makes it leave a trace (D-029): in every file without `"use client"`, each component passes the use ids it received on to the tags it returns, as `data-pp-sc` (its own use first). A returned element carries them as an attribute, a returned client component as a prop, a returned server component joins them onto its own; the reader collects `data-pp-sc` beside `data-pp-at`. What stays unknown: the root layout and pages, which Next draws itself (they have no use in the code), and a component that returns only `children` (no tag to carry the id; the build lists them). For those, the brief says so and lists the component's use sites from the manifest.

Result for the example: drawn at `card.tsx:12 <span>` ... used at `turnover-card.tsx:40 <Card>`, used at `overview-page.tsx:118 <TurnoverCard>`, and so on up to the page.

`__reactFiber$` is not an official React API. If React changes it, the widget falls back to the `data-pp` ids alone (drawn at only). The component-chain spike checks it on the real app's real build, and a test in the sample app catches a React upgrade that breaks it.

### 4.5 Which location the brief leads with

A shared component's `<div>` (drawn at `src/components/card.tsx`) is rarely what the reviewer means. The reviewer means *this* card on *this* page. So each project lists its **shared folders** (the real app: `src/components`, `src/lib`). The brief leads with the nearest usage site **outside** the shared folders, and lists the full chain under it.

### 4.6 The manifest

The manifest is made of **pieces**, one per source file (D-018). A piece lists that file's stamped tags in element-number order:

```json
{
  "file": "src/overview/components/turnover-card.tsx",
  "code": "h2k8w1q0",
  "elements": [
    { "line": 12, "col": 6, "tag": "span", "kind": "drawn", "component": "TurnoverCard" },
    { "line": 40, "col": 4, "tag": "Card", "kind": "usage", "component": "TurnoverCard" }
  ],
  "noRoot": []
}
```

`line` counts from 1, `col` from 0. `noRoot` lists the file's server components that return no tag, so their use cannot be passed on (4.4). The shapes are shared zod schemas in `packages/shared` (`manifest/manifest-schemas.ts`), with the types read from them.

A **build's manifest** is a short list that points at pieces by their **fingerprint** (the SHA-256 of the piece's text):

```json
{
  "project": "shop",
  "commit": "60b66de...",
  "changed": false,
  "created_at": "2026-12-08T12:00:00Z",
  "shared_folders": ["src/components", "src/lib"],
  "files": {
    "h2k8w1q0": { "file": "src/overview/components/turnover-card.tsx", "piece": "3f9a...e1" },
    "9fz0c3m7": { "file": "src/components/card.tsx", "piece": "b07c...42" }
  }
}
```

`component` is the name of the function the tag sits in, read from the source, so it survives minification.

**Looking up an id**: the first 8 characters are the file code, the rest is the element number. Find the file code in the build's list, open that piece, take that element.

**Stored once, uploaded only when new** (D-018). The server keeps each piece once, under its fingerprint, the way git keeps files. To upload a build, CI sends the list; the server answers with the fingerprints it does not have yet; CI sends only those, usually a few dozen per deploy. A piece never changes after it is stored: the same fingerprint always means the same text, so a stored piece cannot go out of date. A file that changes makes a new piece with a new fingerprint. Old pieces are kept, because comments made on old builds point at them; a piece that no kept build lists can be deleted.

The manifest is uploaded to the server by CI, never shipped to browsers. The live app only carries opaque ids.

**Built in M3 step 7 (D-115).** `npx pinpoint upload-build`, run in the app's folder after `pinpoint-build next build`, reads `.pinpoint/build/manifest.json`, sends it to `POST /api/projects/:key/builds`, then sends each piece the server says it lacks from `.pinpoint/build/store/` to `PUT /api/projects/:key/pieces/:fingerprint`, as the exact text, so the server checks the fingerprint on the bytes it got (L-050). A build must name its commit, because a comment finds its build by the commit the page was built from; a build made with changes not in the commit is taken, and a newer upload of the same commit replaces its list. A piece is accepted only if a build of that project lists it. When a comment arrives with opaque ids and a commit, the server looks up the file codes its ids name in that commit's build (`manifestLocations` in `shared`, the same leading rule as 4.5) and stores the places, `source: "manifest"`. A comment that arrives before its build is uploaded keeps `none` until the build has every piece; the last piece, or a list whose pieces are all stored already, places it. A comment never loses places it has. Both routes need `report`, the CI role's only permission: a role without `view` still sees nothing of a project, except the routes needing a permission it holds (11.6). Tried end to end on the sample app's real review build: 39 files uploaded, then none on the second upload, and 17 places from five comments, across 12 source files, each with the right tag at that line and column.

How it is written (D-042, `packages/build-plugin/src/manifest/join.ts`). **The join**, a step after the build, makes the manifest, not the loader. Turbopack keeps each loader's output in its own cache and, on a later build, reuses it without running the loader (Next 16.3 turns this on by default). Pieces written by the loader as a side effect were then missing. So:

1. **The loader only stamps.** It returns the stamped code and keeps it in the stamping cache. It writes nothing else.
2. **The join stamps every file of the file-code table through the same cache, with the loader's own inputs.** For a file the loader stamped that is one lookup; any other file is stamped then. Each piece is stored once under its fingerprint in `.pinpoint/build/store/`, and the build's manifest is written to `.pinpoint/build/manifest.json`. A file with no stamped tag is left out.
3. **The join checks the built app.** It reads every id written into the build output: attributes in pages (`data-pp="..."`), props in code (`"data-pp":"..."`), and the same escaped inside Next's payloads. Next's own cache folder is passed over. Every id must lead to a stamped tag in the manifest. An unknown id, or no id at all when tags were stamped, stops the build with a plain message (`check-output.ts`).

Every file Pinpoint writes is written whole: to a temporary name of its own, then renamed onto the target, so nobody reads half a file (D-015, `fs/write-atomic.ts`). The last build's files are cleared by the build command before Next starts, not from `next.config`, because Next can load its config more than once during one build. For the real app the merged manifest holds about 18,700 entries: 2.6 MB, or about 310 KB compressed.

**The stamping cache** (D-017). Stamping costs about 75 ms per file, twice for a file used on both the server and in the browser. So the loader keeps a local cache in `.pinpoint/cache/`:

- **The key** is the SHA-256 of everything that shapes the output: the plugin's version, the settings that change output (mode, source folders, shared folders), the file's code from `file-codes.json`, its path and its text. The value is the stamped code, its source map, the file's piece, and a SHA-256 of those bytes.
- **It cannot go out of date.** Change any input and the key changes, so the old entry is simply never found again. It is never overwritten or trusted by mistake. The only risk is an input left out of the key, so each input has a test: change only that input, and the key must change.
- **Damage is caught.** Every read checks the stored bytes against their own SHA-256. On a mismatch the entry is deleted and the file is stamped again.
- **It stays small.** It has a size limit; the least recently used entries are removed first.
- **It is written safely.** Several processes can write one entry at the same moment (the server and browser passes of a file). An entry is named by its key, so a copy already there is as good as a new one and is kept (`keepExisting`, D-042).
- **Turbopack's own cache is told what changes the output.** It reuses a loader's output while the file and the loader's options are unchanged, so the options carry the plugin's fingerprint (a SHA-256 of the bundled loader) and a fingerprint of the files moved by a clash (4.3). A changed plugin, or a code moved by a new clash, makes Turbopack run the loader again (D-042).

The second pass of a file and every file unchanged since the last build then cost one lookup.

### 4.7 Hooking into Next.js 16

Next 16 builds with Turbopack. Turbopack can run a webpack-style loader on matching files (`turbopack.rules` in `next.config`). Version 1 runs our Babel plugin through such a loader on `src/**/*.tsx` and `src/**/*.jsx`. A helper wraps the config:

```ts
// next.config.ts in the host app
import { withPinpoint } from "@pinpointjs/build-plugin/next";
export default withPinpoint(nextConfig, {
  project: "shop",
  sourceFolders: ["src"],                        // which folders to stamp; ["src"] if left out (D-013)
  sharedFolders: ["src/components", "src/lib"],  // which of them hold shared parts (4.5)
});
```

`withPinpoint` does nothing unless the environment variable `PINPOINT_BUILD` is `1` (build) or `dev` (section 15). So the plugin can be merged without changing any build until it is turned on. The `pinpoint-build` command sets it (D-041):

```
pinpoint-build next build        clears the last build's Pinpoint files, trims the stamping cache,
                                 runs the build with PINPOINT_BUILD=1, then runs the join (4.6)
pinpoint-build --dev next dev    runs with PINPOINT_BUILD=dev: readable ids, no manifest
```

In build mode `withPinpoint` also writes the file-code table and its settings to `.pinpoint/build/`. Writing them twice is safe: each is written whole and gives the same text. The loader, `withPinpoint` and the command are bundled by esbuild into plain CommonJS in the package's `dist/`, because Turbopack calls a loader as `module.exports` and runs no TypeScript.

What `withPinpoint` adds to the config, as proven by the stamping spike (D-011):

```ts
turbopack: {
  rules: {
    "*.tsx": {
      condition: { all: [{ not: "foreign" }, { path: /^src\// }] },   // /^apps\/sample\/(?:src)\// for the sample app
      loaders: [{ loader: "@pinpointjs/build-plugin/loader", options: { root, mode, sourceFolders, sharedFolders, plugin, clashes } }],
    },
    "*.jsx": { /* the same */ },
  },
}
```

Three details the spike found, each of which silently breaks the build or the stamping if done the other way:

1. **Limit by a `condition`, not by the rule's name.** A rule named `src/**/*.tsx` matched no file at all on Windows, with no warning. The rule is named `*.tsx` and a RegExp path condition, built from the `sourceFolders` setting (`/^(?:src)\//` for the real app), keeps it to those folders; `{ not: "foreign" }` keeps it out of `node_modules`. The setting is checked when the config loads, so a wrong folder stops the build with a plain message (D-013). **The path is seen from Turbopack's root folder**, which in a monorepo is above the app, so the condition starts with the app's place in it (`apps/sample/` for the sample app). The root is found as Next finds it: `outputFileTracingRoot`, else `turbopack.root`, else Next's own search, called directly (`next/turbopack-root.ts`, D-041).
2. **No `as`.** The loader returns TSX, so the file type does not change. `as: "*.tsx"` renamed every file to `x.tsx.tsx` and broke every import.
3. **The loader must sit inside the host app's folder.** Turbopack does not resolve files outside the project. Installed as a dev package, `@pinpointjs/build-plugin` sits in the host app's `node_modules`, which is inside. Loader options must be plain values (strings, numbers, arrays, objects), not functions.

Measured cost on the real app is in D-011 and section 17.9. If the loader route had failed, the fallback was an SWC plugin (written in Rust) or a webpack build (risk R1).

### 4.8 How it scales

Every action that grows with the code or with the page, from the measured the real app build (564 files, 18,685 ids) scaled to a frontend of **100,000 files** (about 3.3 million ids). Every technique, in use or planned, is listed here; a new one gets a design-changes.md entry first (D-019).

| # | Action | When | How the cost grows | At 100,000 files, without the technique | Technique | Status |
|---|---|---|---|---|---|---|
| A1 | Stamp ids into a file | Every build | With the amount of code; each file read once, the least possible | About 75 ms per file, twice: about 4 hours of work, 25 minutes on 11 cores | **Stamping cache** under a fingerprint of all inputs (4.6, D-017) | Built in M1 |
| | | | | | **Skip files with no JSX** after a quick text check, without a full parse | Built in M1 |
| | | | | | **Turbopack's own cache**, told of every input that is not in the file (plugin and clash fingerprints, D-042): an unchanged file is not handed to the loader at all | Built in M1 |
| | | | | | **SWC plugin** (Rust, roughly 10 to 20 times faster), only if A1 is still too slow after the cache | Later, if measured too slow |
| A2 | Make one id | Every stamped tag | Fixed tiny cost per tag | Negligible | One SHA-256 per file for its code, a counter per tag | Built in M1 |
| A3 | Keep ids unique | Every build | With a random id, the chance of a clash grows with the square of the id count (about 1 build in 200 at this size) | Wrong code locations | **Two-part ids** and the **file-code table** made before stamping (4.3, D-016). No clash possible | Built in M1 |
| A4 | Make the pieces | Every build | One cache lookup per source file, in the join | 100,000 lookups: about a minute in one process | **The join stamps through the stamping cache** after the build, so the pieces never depend on whether Turbopack ran the loader (D-042). Each piece stored once, named by its fingerprint | Built in M1 |
| | | | | | **Several processes for the join**, if one is measured too slow | Later, if measured too slow |
| A5 | Check the built app | Every build | With the size of the build output; each id checked with a table lookup | A few seconds of reading | Every id in the output must lead to a stamped tag; an unknown id, or none, stops the build (D-042) | Built in M1 |
| A6 | Store and upload the manifest | Every deploy | With the number of ids, **repeated every build** | About 460 MB raw (55 MB compressed) per build | **Pieces stored once under their fingerprint**; only new pieces uploaded (4.6, D-018) | M3 |
| | | | | | Pieces no kept build lists are deleted | M3 |
| A7 | Look up one id | When a comment is made | Stays near-instant: an indexed lookup in the database | Microseconds | Split the id; file code is the key of the build's list; element number is a position in the piece | M1 to M3 |
| A8 | Extra size in the browser | Every page load | With the page's own code, not the whole code base | Still about +10% | Stamped only when `PINPOINT_BUILD` is set; never on client builds (17.9) | Decided |
| A9 | Find a comment's element on the page | When pins are drawn | One search of the whole page per pin | 50 pins on a page of 10,000 elements: a few ms | **One walk of the page** building an id-to-elements table, then a lookup per pin | M4 |
| A10 | Read the usage chain | When an element is picked | With the depth of React's tree above it | Tens to hundreds of steps | Walk `return` upward once (4.4) | Measured (D-027): up to 137 steps, all 385 chains of a dashboard in 3.8 ms; enough |
| A11 | Take a picture | When a comment is made | With the number of elements copied (about 10 to 20 ms each before the techniques), not with the size of the code base | A the real app dashboard of about 600 elements: about 13 s | **Copy only what is on screen**: an element with nothing on screen keeps its size but not its contents (D-030) | Measured: dashboard 12.7 s to 3.7 s with the next technique |
| | | | | | **Skip style variables**: each element's own worked-out styles are copied, not the 262 `--name` variables the real app sets on each | Measured: about half the time on its own |
| | | | | | **Wait only for images that can show** (a patch to the library): hidden or off-screen lazy images never load and made every picture wait 30 s | Measured: 30.5 s to 0.4 s on the test page |
| | | | | | **One copy per comment**: the close-up is cut from the whole-screen picture, not copied again | Built in M1 (the widget) |
| A12 | Store pictures | Every comment | With the number of comments | 1,000 comments about 30 to 150 MB | WebP, at most 1600 px wide (7.4) | Measured (D-030) |
| A13 | Keep the widget on top | When the app opens or closes a dialog or popover | With those openings, not with the page's own changes | Lifting the widget on every change to the page: hundreds of times a second on a live dashboard, each one closing and reopening it | **Lift only on a `toggle` event or a dialog's `open` changing** (6.1, D-034) | Built in the spike |
| A14 | Shield the app from the widget's events | Every pointer, mouse, focus and key event on the page | Fixed tiny cost per event | Negligible | **One listener per event kind on the window**, registered by the loader before the app's code, checking where the event started; no listener per element | Built in M1 (D-045) |
| | | | | | **A copy for the widget**: an event from the widget is handed back to it as a copy that cannot leave its Shadow DOM, one copy per event (D-046) | Built in M1 |
| A16 | Download the widget | Each page load while Pinpoint is on | With the widget's own code, not the app's | 528 KB with the shared zod schemas | **No zod in browser code**: plain limits and hand checks (D-047); 69 KB, 27 KB compressed; a test fails if zod returns | Built in M1 |
| A15 | Add the widget's fonts | Once per page | Once; the browser lays the page out again | One full layout of the page | **Both fonts added once, at start**, never per comment or per pick | Built in the spike |
| A17 | Name the outlined element | Each time the outline moves to another element | With the words inside the element and the depth of React's tree above it | Reading every word of a whole page section on each move: tens of KB of text per move on a large page | **Words read only up to 400 characters**, enough for a 40-character name; **at most 30 steps** up React's tree, and only for an element a library drew; an element of the app's own code is named from its id, with no walk (D-049, D-054) | Built in M1 |
| A18 | Move with the arrows | Each arrow press, never on mouse moves | Up: one step. Down, left, right: with the stamped elements inside the holder (one search of it) | A page root holding thousands of stamped elements: a few ms per press | **One search of the holder per press**; nothing is worked out ahead | Built in M1 |
| A19 | Keep the outline on its element | Each frame while an outline is drawn (picking, or the form open) | Fixed: one element's place read per frame, whatever the page's size | Without it: an outline left behind whenever the page moves without a scroll event | **One place-read per frame** for the one outlined element, redrawn only when it moved by a tenth of a pixel or more; the frames stop when nothing is outlined (D-050) | Built in M1 |
| A20 | Record a deploy's commits and a build's file list | Every deploy and every review build upload | With the commits a deploy names (up to 2,001) and the files a build lists; a deploy repeating commits already recorded adds only the new ones | Not with files: a deploy is at most 2,001 rows; a build of 100,000 files is 100,000 rows | **Sent in slices under the database's limit on values in one query** (SQL Server takes 2,100, so 666 commits or 500 files a slice; the others 1,000 rows a slice); on SQL Server, which has no "add unless it is there", **each slice adds only the rows not there yet, in one query**, and tries rows one at a time only when another change added the same ones at that moment (trying every row on its own made the largest deploy repeated pass 20 s; in one query it takes about 5 s for both deploys, D-131) | M3 |
| A21 | Changes meeting on one document (MongoDB) | When several changes at the same moment change one comment, one project's next number, or the record of changes | With how many meet: each turned away runs again, after a pause that grows | 24 comments sent to one project at once: 3.5 s on MongoDB, 1.8 s on Postgres (D-133) | **Pauses of up to 5 ms doubling to 100 ms, their length left to chance**; the held part kept short (a comment's number is raised after its first thread line is written) | M3 |
| A22 | Freeze the page | Every timer the app sets while Pinpoint is on; every 200 ms while frozen | A fixed tiny cost per timer call; while frozen, with the number of animations on the page | Holding nothing: the tooltip or message goes before it can be chosen | **The page's timers wrapped once**, as the widget starts; each call goes straight through unless the page is frozen. **Animations looked for every 200 ms**, only while frozen, never every frame. **The widget's own timers** come from before the wrapping (esbuild's inject), so they cost nothing extra (6.3, D-186) | Built in M5 |

When a "Later" technique is taken up, it is measured on the sample app and, where possible, on a private the real app's copy, before and after.

---

## 5. The loader

### 5.1 Rules

- Started once, before the host app's own code: in Next, from `instrumentation-client.ts`, which Next runs first, so recording sees the app's first requests and errors (D-045). Under 3 KB compressed.
- For a normal user it does **nothing** beyond checking two things on page load. No requests, no timers, no patched functions.
- It can never throw an error into the host app. Everything is wrapped in `try/catch`, and network calls have a 5-second timeout.

### 5.2 When it wakes up

**Start Review** opens the project's first registered address in a new tab (D-227). The browser removes the launch information before feedback is collected. A review stays active in that tab across page loads. **End Review** clears the session and reloads the current page. Existing manual links still use the pp switch and remember it in local storage. Ordinary visitors load only the installer.

### 5.3 What it does once awake

1. Starts three small **ring buffers**. A ring buffer is a fixed-size list where the newest entry pushes out the oldest, so memory never grows:
   - **Requests**: the last 50 `fetch` and `XMLHttpRequest` calls: method, address, status, time taken, response size, time. No bodies in v1.
   - **Errors**: the last 20 of `window.onerror`, unhandled promise rejections and `console.error`.
   - **Steps**: the last 30 clicks and key presses on stamped elements (element id plus a friendly name), for reopening dialogs later (section 8.4).
2. Fetches the widget from the server at once, once the page has its body (D-059). The widget shows its folded button, with Pinpoint's own icon and tooltip, from the start. Picking starts only when the reviewer asks for it: a click on the folded button or `Alt+C`. If `Alt+C` is pressed before the widget has arrived, the loader keeps the keys from the app and remembers the ask (`hub.asked`), and the widget opens with picking on (D-049).
3. Only if the widget cannot be fetched does the loader show its own small button in the corner (inside its own Shadow DOM, section 6.1), saying "Pinpoint can't connect right now. Try again" (the words are also its name for screen readers). A click tries again and opens with picking on. Its style is kept short, since the loader must stay under 3 KB compressed.

Before anything else, it registers the event shield's listeners on the window (6.1): being first, they see every press, key, focus and input event before any of the app's listeners.

Because it starts recording at page load for signed-in reviewers, the requests that drew the page are already captured when they comment.

### 5.4 The host app's context hook (optional)

The host app may tell Pinpoint about its own state, which is saved with each comment:

```ts
window.__pinpoint?.setContext({ account: "acme", store: "Acme North", view: "Monthly", role: "Admin" });
```

The real app calls this from the place that already knows the account, store and view. It is optional: the address already holds most of the real app's state, since tabs and filters live in the address.

---

## 6. The widget: what the reviewer sees

### 6.1 Isolation

The widget draws inside a **Shadow DOM**: a sealed-off area of the page whose styles cannot leak in or out. The real app's Tailwind styles cannot break the widget, and the widget cannot change how the real app looks.

Proven in the style-isolation spike on a hostile test page and on the real app (D-034). Each technique below failed its check when switched off.

- **Sealed both ways.** The widget's host element is reset with `all: initial !important` (without `!important`, an app rule such as `* { margin: 7px }` wins), and the widget defines its own colours and sizes as style variables on its outer box, because the app's variables pass into a Shadow DOM.
- **Under `<html>`, not `<body>`.** Apps put zoom and transforms on `<body>`, and dialog libraries switch off everything else in it.
- **Staying on top.** A high `z-index` is not enough: the browser's own dialogs and popovers sit in the top layer, above any `z-index`. The widget's host is itself a manual popover in the top layer, and is lifted again only when a dialog or popover opens or closes.
- **The app's dialogs stay open** while a reviewer comments on them (D-032):
  - **Event shield:** listeners on the window, at the start of each event's journey, stop every pointer, mouse, focus and key event that starts in the widget from reaching the app, so "clicked outside" and "focus left" never fire. The shield then hands the widget a copy of the event that cannot leave its Shadow DOM (`composed: false`), so the widget uses ordinary event handlers (D-046). Esc in the widget does not reach the dialog.
  - **Switched-off guard:** `inert` or `aria-hidden` put on the widget's host by a dialog library is removed at once.
  - **Into the browser's own dialog or popover:** while one is open, the widget's host moves inside it, because the browser makes everything outside a modal dialog unclickable and closes a popover on any click outside it. It moves back when it closes.
  - **Picking inside a dialog** stops the press itself (pointer down, mouse down, up and click), so the picked button is not pressed.
- **Font:** Inter, with the clear-letter options on, and the system font as fallback (D-032). Code locations and ids use JetBrains Mono, with the system monospace font as fallback (D-033). Both are bundled with Pinpoint, served by Pinpoint's server with permission for other sites to read them, and added through the browser's font list (`FontFace`) under names only Pinpoint uses, so no style is added to the app. Never fetched from an outside font service.

### 6.2 The toolbar

Two forms (D-055):

- **Folded**: one small round button in the bottom-right corner, while not picking. A click (or `Alt+C`) starts picking and opens the bar. If the widget cannot be fetched, the loader shows its own button instead, saying so (5.3).
- **The bar**: fixed across the whole width of the bottom of the screen while picking. Stopping picking folds it back into the button.
- **Shrunk, still picking** (D-064): the bar's Shrink button folds it into the same round button while picking goes on, so it takes only the corner. The button then shows that comment mode is on (a ring around it, and the tooltip "Comment mode is on" with "Show the bar"). A click on it opens the bar again; `Alt+C` still stops picking. The last state is kept in the browser: picking starts shrunk if the bar was left shrunk, and open if it was left open (D-065).

Pinpoint stays over anything the page draws, a bar the page fixes at its own bottom included. What Pinpoint takes from the bottom of the screen (the bar's height, or the button's corner) is given to the page as extra padding at the bottom of `<html>`, so the page's last part can always be scrolled up above it; the page's own padding is added to, and put back exactly when Pinpoint is turned off. The padding is one rule in Pinpoint's own `<style>` element, never a change to `<html>`'s attributes: the widget can arrive before a React app has hydrated, and React stops with a mismatch if `<html>` differs from what the server drew (D-059). The folded button carries Pinpoint's own mark, a pointer with three click marks; on hover or keyboard focus the pointer pulls back and presses in and the marks burst out from its tip, once (still for people who ask their computer for less motion) (D-060). It shows Pinpoint's own tooltip on hover or keyboard focus ("Enter comment mode", with the `Alt+C` key). What the page itself fixes to the bottom of the screen cannot be scrolled and stays under the bar. The label, the menu, the words chip and the form are placed above the bar, and within the page's visible width (without its scrollbar).

**The notification** (D-056) says how the last comment's sending went, and any other news Pinpoint has for the reviewer. It is one card at the bottom-right, above the bar or the small button, the same whether picking is on or off; the bar has no sending line. "Sending…" stays, with a turning ring, until it is done; "Sent as SAMPLE-3" stays five seconds, with a tick; a problem stays, in red, until it changes or the reviewer closes it. Help opens over it.

The bar has Comment (no icon), a few short lines, Freeze (while picking, D-186), Shrink, Help and End Review; the rest come with their milestones (D-048, D-049, D-050). The lines are: what is happening ("Point at any part of the page, then click it", "You chose: Heading: Dashboard"); and tips for what can be done now (following the mouse, or with a selection), each with its key or icon, including `Alt+C` to use the page, with a "Hide tips" link.

| Control | What it does |
|---|---|
| Comment | Turns comment mode on and off (shortcut `Alt+C`); while it is on the button says "Exit comment mode". Opening Pinpoint turns it on. |
| Freeze | While picking: freezes the page so what goes by itself stays (shortcut `F`), and lets it go again; pressed while frozen (6.3, D-186) |
| Help | Opens "How to use Pinpoint": every way to turn it on, select, move and comment, and the "Show tips in comment mode" switch |
| Pins | Shows or hides pins for this page |
| Count | Open comments on this page, and fixes waiting for this reviewer's check |
| Inbox | Opens the inbox in a new tab |
| Name | Who is signed in, sign out |

**Tooltips** (D-067). Every control that explains itself on hover, in everything Pinpoint draws, uses Pinpoint's own tooltip card, never the browser's `title` box. It shows after 0.3 s of mouse hover or at once on keyboard focus, never on touch; it goes when the mouse leaves, on a press, when the focus moves on, or on Esc. It sits centred above its control, moved in to stay 8 px inside the screen, or below the control when there is no room above. It can carry a softer second part ("Show the bar") and a key (`Alt+C`). When it says more than the control's name, the control is described by it while it is shown; when it repeats the name, screen readers do not hear it twice. A lint rule refuses `title` on the widget's tags.

### 6.3 Picking

Picking is on as soon as Pinpoint opens, from its button or `Alt+C` anywhere on the page (D-049). It has two steps, so the reviewer always sees what they are about to comment on.

**1. Select.**

- Moving the mouse draws a **blue outline** around the stamped element under it. The outline does not catch the mouse, so the page underneath still responds to hovering.
- A label names it in plain words (6.4), on one line. It sits above the outline, or beneath it when there is no room above, is always wholly on the screen, and never covers the outlined element. The tips are in the toolbar (6.2): what to press, drawn as a key or a small icon, then what it does ("↑ Bigger"), for what can be done now (D-053).
- The tips can be hidden once known, from the toolbar or Help; the choice is kept in this browser, and Help turns them back on (D-050).
- The outline stays on its element however the page moves it, with or without a scroll event: an animation, a change of layout (D-050). A page pulled past its top by a touchpad moves out of the page's own sight, so while picking the page is held still: it does not bounce (D-051).
- **A click selects** what is outlined: the outline stays there and stops following the mouse. It opens no form.
- The arrows move the outline: `Arrow up` to the nearest element around it that is visibly bigger ("the whole card"), `Arrow down` into it (or back the way Arrow up came), `Arrow left` and `Arrow right` to the elements beside it. Elements drawn exactly over one another, and holders whose box is elsewhere (a menu's portal), are passed over, so every press visibly moves the outline (D-051).
- The keys steer picking wherever the focus is, also on Pinpoint's own toolbar; only the form, the menu and Help keep the keys they use (D-051).
- `Esc` lets go of a selection; with nothing selected, `Esc` stops picking. The mouse wheel scrolls the page as usual (D-048).
- Presses are caught while picking, so picking a button does not press it and an open menu or dialog stays open. Outside an open menu, the page beneath its invisible click-catching sheet is outlined, not the sheet (D-052). To use the page itself (open a menu), press `Alt+C`: one press stops picking, even with something selected; a second starts it again (D-053).
- **Freeze the page** (D-186): `F` while picking, or the bar's pause button, freezes the page, so a tooltip, a menu that opens on hover or a message that goes by itself stays while the reviewer moves onto it and chooses it. While frozen, the mouse's moving, entering and leaving and focus that moves do not reach the app (the outline still follows the mouse); the app's timers (`setTimeout`, `setInterval`, `requestAnimationFrame`) wait, and what came due runs when the page is let go, an interval with one tick owed; the app's animations and transitions pause where they are. The bar's line starts with "The page is frozen." and the button shows pressed. `F` again, the button, the form closing (sent or cancelled) or picking stopping lets the page go. An `F` typed into one of the page's boxes stays a letter. On a frozen page, parts the mouse passes through (`pointer-events: none`, as a chart library draws its tooltip) can be chosen too: the browser leaves them out of what is under the pointer, so they are read once as the page freezes, and the smallest part under the pointer wins, so a tooltip's row is chosen over the chart beneath it and a see-through layer never hides the button under it. What cannot be held: timers set before the widget started, a library that kept its own copy of `setTimeout`, and what the browser draws from CSS `:hover` alone. The widget's own timers are never held: its bundle takes them from before the freezer wrapped the page's (`src/real-timers.ts`, esbuild's inject), and a lint rule keeps the widget's code calling them bare.
- Elements drawn by a library (a menu item, a pop-up) can be picked too: they carry the place the app's code used the library's component (`data-pp-at`, D-049).

**2. Comment.** A right-click on the selection opens a menu of the four kinds (Change, Bug, Question, Note), each with its icon and letter; choosing one opens the form with that kind chosen (D-050). The menu takes the keyboard: arrows move, the letter or `Enter` chooses, `Esc` closes. `Enter` on a selection opens the form at once, as a Change. The outline stays on the selection while the form is open. Cancel keeps the selection; sending lets go of it, and picking carries on.

There are three ways to pick:

| Way | How | Saved as |
|---|---|---|
| Element | Click the outlined element, then right-click it and choose a kind, or press `Enter` | The element's anchor |
| Words | Select text with the mouse, then click "Comment" on the small chip that appears | The element's anchor plus the exact words (7.3) |
| Area | Drag a box (for part of a chart, or empty space); `Shift` is not needed (D-051). The menu opens where the drag ends | The smallest stamped element containing the box, allowing a slip of the hand: each side may run past it by 15% of the box's size, at most 12 pixels (D-058); plus the box's position inside it, which may then start just outside it |

### 6.4 Plain names

The label, the comment and the saved page name what was picked in everyday words a reviewer can check by looking (D-069). Never a tag or class name, and never a name from the app's code: not a component's ("Menu positioner") nor a file's ("Figure card"). Those are developers' words, and the code location saved with every comment already carries them for developers and agents. The name is the first of these that exists:

1. Its accessible name: `aria-label`, or a button's or link's text, said with its kind ("Button: Save budget"). With no kind, the name alone ("Sales by month").
2. "Icon", for a small picture up to 32 by 32 pixels (a chevron, a plus), or a box holding only one.
3. The nearest heading inside a card or section ("Card: Monthly turnover"). A box is called a card only if it is drawn as one, with a border on every side or a shadow; a plain box around a page is a section ("Section: Dashboard", D-049).
4. For a box with no kind that only wraps one thing (a library's positioner around a menu, a portal's holder), that thing's name ("Menu: AM Alex Morgan"). Hidden helpers beside it (focus guards, anything marked hidden or not displayed) do not count.
5. The visible text, cut to 40 characters: "Text: $12.40 per bbl" for words alone, "Area: …" for a box holding several things, "Card: Revenue $21,200 …" for one drawn as a card.
6. The kind alone ("Chart", "Table row", "Image", "Divider"), or "Area".

Kinds are said in everyday words: Header, Footer, Side panel, Main area, Divider, Choices, Search box, Tick box, Drop-down. Words from separate elements keep a space between them ("AM Alex Morgan", not "AMAlex Morgan"). A control inside its `<label>` is named by the label's own words, without the control's ("Drop-down: Category", not every option of the drop-down; D-054).

### 6.5 The comment form

Opens next to the picked element:

- **Kind**: Change (default), Bug, Question, Note, each with its icon; the kind chosen in the right-click menu is already chosen. The text box asks a question that suits the kind ("What goes wrong?" for a bug).
- **Title** (optional): one short line, up to 120 characters, naming the comment in lists ("Refund button is hidden"). Left empty, lists show what was picked and the comment's first line instead (D-061).
- **Text**: free text, as long as needed.
- **Include the whole screen**: on by default. The element's own close-up is always included.
- **Send**. The reviewer sees "Sent as APP-42" and can carry on at once. Sending happens in the background and retries if the network drops.

### 6.6 Pins and threads

- Each open comment on the current page shows a numbered pin at its element. Pins move with scrolling, resizing and content changes.
- Clicking a pin opens its thread in a side panel: the comment, replies, status changes, and buttons for what this person may do (Reply, Accept, Reopen).
- If an element cannot be found, the pin goes to a "Could not place" list in the panel, with its screenshot (section 8.3).

**Decided for M4 (D-112): the whole life cycle on the page, for everyone it is allowed to.** Pins are not a reviewer's feature: anyone whose role may `view` the project's comments sees its pins on the app's page, and anyone else sees none (the server sends them nothing; the widget asks as its signed-in person, 11.2). What a person may do from a pin follows their own permissions, the same `may()` as everywhere else: reply, claim, mark fixed, answer, won't do, accept (or accept their own), reopen, pass on (D-108); a button for something they may not do is not shown. The pin's colour says where the comment stands (open, being worked on, fixed, live, done), so walking through the app shows what is waiting and what is fixed. The panel shows the thread oldest first: who commented, who or whose agent took it on, the commit that fixed it (12.4), the deploy that made it live (12.3), who accepted or reopened it. Each person can narrow the pins: all, mine (made by me, claimed by me, or passed on to me), waiting, or fixed and waiting for a check. Every pin's panel has **Open in Pinpoint**, to the comment in the inbox (the saved page until the inbox's comment page exists; a friend's suggestion).

**As built (D-157).** The widget asks `GET /api/projects/:key/pins` for the page's comments in its place: every status, newest first, the 200 newest, each with what finds its part again, its close-up and the asker's part in it for "mine". A comment made on the same path with a query belongs to the page. The part is found with one walk of the page, by id, then use chain, then CSS path, then text, scored as in 8.2; sure only at 50 or more and 10 ahead, otherwise dashed with the close-up. Pins follow scrolling, resizing and the app's changes, fade while a new comment is being made, and are read again on another page, every 30 seconds while looked at, and after any change from the panel. The panel opens from a pin button beside the small button: the four filters with counts, done ones on request, "Could not place" with the reason and close-up, one comment's thread with the actions its role allows (from the rules the inbox uses), a reply box and Open in Pinpoint. Choices are kept per browser.

**Dots and groups, and the panel's thread (D-179).** A page with many comments stays readable: each comment is a small dot, its middle on its part's top left corner, coloured by where it stands (dashed when not sure). Hovering or focusing a dot grows it into the numbered pin with its title, and outlines the part on the page; the open comment's dot stays numbered and its part outlined. Dots that would touch (within 22 px) become one round count; pressing it lists just those comments in the panel, with Show all. In a comment, the panel says who made it, who works on it and who it was passed on to as labelled rows with each person's round mark (Me for the signed-in person); the conversation shows what someone wrote as a card under their name and what they did, and everything else as quiet one-line activity, as the inbox does (D-178); the actions stay in view under the scrolling thread; the reply box is one card that grows with the words, says Ctrl Enter sends, and counts down near the most a reply may hold. The two switches (done ones, pins on the page) are toggles.

This is the page's half of one loop. The other half is the developer's computer (M2, section 14): `pinpoint pull --mine` (or the MCP tools) brings the comments they hold into `.pinpoint/comments/`, they or their agent change the code, and claim, reply and fixed go back to the server, as does a commit that says `Fixes SAMPLE-12` (12.4). Both halves read and write the same comments, threads and permissions on the one server, so a fix made on a computer shows on the page's pin, and an answer given from a pin shows in the next pull.

---

## 7. What a comment captures

### 7.1 Everything saved, in one table

| Group | Fields | Source |
|---|---|---|
| Who and when | author, time, environment, commit | Sign-in, server, loader |
| Where in the app | full address, page title, screen width and height, pixel ratio, browser | Browser |
| App state | account, store, view, role (from the context hook) | Host app via 5.4 |
| The element | anchor (7.2), plain name | Widget |
| The code | drawn at, usage-site chain, leading location (4.5); in local mode the owner chain (15) | Manifest of that commit, or the readable ids |
| What was said | kind, optional title, text | Reviewer |
| Pictures | close-up of the element, whole screen with the element outlined | Widget (7.4) |
| Data behind it | last 50 requests, last 20 errors | Loader ring buffers |
| How to get there | last 30 steps | Loader ring buffer |

### 7.2 The anchor

Several clues, because any single one can break when the page changes:

```json
{
  "pp_id": "9fz0c3m7aa",
  "usage_chain": ["h2k8w1q0zd", "m1q7c0x2kp", "a8d6r0w4yt"],
  "index": 2,
  "text": "$12.40 per bbl",
  "role": "text",
  "accessible_name": null,
  "css_path": "main > section:nth-of-type(2) > div > div:nth-of-type(3) > span",
  "rect": { "x": 812, "y": 344, "w": 96, "h": 28 },
  "scroll": { "x": 0, "y": 420 },
  "words": null,
  "area": null
}
```

- `index`: when the same element id appears many times (rows of a table, cards from a list), which one, counted in page order.
- `rect`: position and size on the page, not the screen, so scrolling does not change it.

### 7.3 Words

For a text selection, the anchor also saves the words the way the W3C Web Annotation standard does (its "text quote selector"): the **exact** words, and up to 32 characters **before** and **after** them. The surrounding words tell apart two identical phrases on one page.

### 7.4 Pictures

Proven in the picture spike (D-030). How it works, for a newcomer: [L-014](learning-log.md#l-014-how-a-page-becomes-a-picture-inside-the-browser).

- **Taken in the browser** by copying the visible page into an image (the `modern-screenshot` library), without a screen-sharing permission window or an extension. **One copy per comment**: the whole-screen picture and the close-up are both cut from it.
- **Every way of drawing works**, not one chart library: charts on a 2D canvas, in SVG (the real app's ECharts uses SVG, not canvas), in WebGL, and in plain HTML and CSS; dialogs, pop-ups drawn at the end of the page, the browser's own `<dialog>` and popover, sticky headers, scrolled areas, shadow DOM and frames from the same site. Measured against Chrome's own screenshot: charts and pop-ups within 0 to 3% of pixels, almost all of it the soft edges of text.
- **WebGL:** a WebGL canvas forgets its drawing once shown, unless asked to keep it. In review builds only, the loader asks every WebGL canvas to keep it (`preserveDrawingBuffer`), before the app starts.
- **The repairs**, each read from the live page and written onto the copy: form values; scrolled areas (moved back by their scroll); fixed and absolute elements (placed by their used `left` and `top`, and moved out of a scrolled area that would clip them); sticky elements (measured by unsticking them for one moment); top-layer dialogs and popovers (moved to the top, with their dimmed background drawn in); same-site frames (pictured on their own); the body's background (filling the window); text on one line kept on one line; table columns kept at their widths on screen; a drop-down's options never left out; plain controls the page has not styled keep the browser's own look (D-066).
- **Speed:** the library waits only for images that can appear in the picture (a patch to it, D-030), copies only what is on screen (the rest keeps its size, not its contents), and skips style variables. On the real app a picture takes 1.5 to 4.5 seconds instead of 6 to 26; on a simple page well under 1 second. Taken after the reviewer clicks "Comment", while they write.
- **Cannot be copied, shown as labelled boxes:** images and frames from another site that does not allow reading, and the open list of a plain browser drop-down (the system draws it, not the page). The browser's scroll bars are left out.
- **Known small differences:** the soft edges of text (up to about 3% of pixels on text-heavy screens); on a long table the lowest rows may land up to about 3 px low (the copy's layout is exact, the shift happens when the browser draws it); on a phone, a page not made for phones is zoomed out to about a quarter of its size, and thin lines (a drop-down's border, a table's lines) land about a pixel off, so 5 to 20% of such an element's pixels differ (D-066). None moves a pin: a pin records an element, not a pixel.
- **The three M1 checks (D-031, D-063)** run the widget's own picture code (not the spike's copy) on the spike's test page, with `npm run check:pictures`. Each case is pictured in Chromium, Firefox and WebKit (the engine Safari is built on; Safari itself needs a Mac: M6 ran the whole-flow tests in WebKit, D-213), at desktop (1440 × 900), tablet (820 × 1180, 2×) and phone (390 × 844, 3×) sizes. The phone size shows the test page made for phones: one column, and the viewport line a Next.js app sends with every page. The page made for wide screens is also run on the phone, reported as the known difference above and not scored (D-066). Each picture is compared with that browser's own screenshot of the same moment, element by element. An element passes when at most 5% of its pixels differ; what no web page may read (another site's frame and images) is a labelled box by design and is not scored. A browser that fails is not given the in-page picture: it offers screen sharing instead, saying why. None of the three fails, so none needs it; phone browsers could not offer it, as they have no screen sharing for web pages. On this computer WebKit sometimes never finishes loading a test page whose files the test server has all sent (seen at the phone size late in a full run; the server answered the same page in 86 ms): the check then asks the server directly, opens the page once more in a new tab, and prints "loaded on the second try" with both facts. A page that fails twice fails the check (D-074).
- **A page that changes mid-picture (D-063):** while the copy is made, the widget watches the page for changes to what is on screen (text, elements added or taken away, attributes; Pinpoint's own parts left out). If anything changed, the picture is taken again, once. If the page changed again, the picture is kept and marked **possibly mixed**, and the saved comment says so beside it. A canvas is copied in one step, so it is never half old and half new.
- **What the screen shows (D-063):** on a phone or tablet, a page made for a wider screen is shown zoomed out, and the reviewer may zoom in. The whole-screen picture is the part the screen shows (the visual viewport), not the page's whole layout width, and that part is saved with the comment, so the saved page draws its box in the right place. The picture is drawn at the screen's real density: the device's pixel ratio, read from the `resolution` media query, times the visual viewport's zoom (WebKit folds that zoom into `devicePixelRatio`, Chromium does not) (D-066).
- Saved as WebP, at most 1600 pixels wide. The close-up keeps 16 pixels of space around the element.
- **Measured sizes** on the real app and the test page (WebP shrinks flat screens very well):

  | Picture | Expected before the spike | Measured |
  |---|---|---|
  | Close-up of an element | 10 to 50 KB | 1.5 to 73 KB, most under 20 KB |
  | Whole screen, 1600 px wide | 80 to 250 KB | 22 to 85 KB |
  | One comment, both pictures | 100 to 300 KB | about 30 to 150 KB |
  | 1,000 comments | 100 to 300 MB | about 30 to 150 MB |

  At typical storage prices (about $0.02 to $0.03 per GB a month), 1,000 comments cost under one US cent a month to keep. Storage is not the cost to worry about; the server is.
- Uploaded with a short-lived upload address (9.4). Since D-137 the address is the server's own, and pictures pass through it to the folder or the bucket: the bucket needs no setup for browsers, and every picture is checked before it is kept. Sending them straight to a bucket can come later.

---

## 8. Finding the element again

Used for pins, for "open at this comment", and to check a comment still matches the current version.

### 8.1 Steps

1. **Same id.** Look up every element with `data-pp = anchor.pp_id`.
   - Exactly one that agrees with the part: done.
   - Several, one or more agreeing: score them (8.2) and take the best.
2. **Same file.** If the id is gone or names another part (the code changed), look among the elements drawn by the part's own file (a dev id's path; a build id's 8-letter file code) that agree with it, the innermost of a holder and what it holds, then score, each counting its place among the elements with its own id. If nothing of that file is on the page, the part is not either (a closed tooltip, a dialog not open): not found, and the later steps are skipped.
3. **Same usage chain.** Elements whose usage chain shares the most entries with the anchor's, of those that agree, then score.
4. **CSS path.** Try `anchor.css_path`, if what is there agrees.
5. **Text.** Search the page for `anchor.text`. For words, use exact plus before and after.
6. **Not found.** Show it in "Could not place" with its screenshot, saying why: "not showing right now" when nothing of its file is on the page (step 2: open the tooltip, menu or panel and the pin comes back), "hidden right now" when found with nothing to see, and "no longer here, or has changed too much to find" otherwise.

If a step finds a match, later steps are skipped. **Agrees** (D-187): the same or very close words (at most one change in five letters), or the same accessible name; a part saved with neither cannot be checked, and any element agrees. Once the code has changed, an id can name another part: a dev id is the file, line and column, so lines added or removed above move it; a build id counts the file's tags, so tags added or removed above move it. And the places a part was used at are shared by everything on its page. A wrong part shown as sure is worse than no pin (M5, T-18 to T-20).

### 8.2 Scoring candidates

Each candidate gets a score out of 100:

| Clue | Points |
|---|---|
| Same `index` among elements with the same id | 30 |
| Same text (or very close, by edit distance) | 30 |
| Same accessible name | 15 |
| Close to the saved position (falls off with distance) | 15 |
| Same size (within 20%) | 10 |

The best candidate wins if it scores 50 or more and beats the next best by 10 or more. Otherwise the pin is marked **uncertain**: it is drawn dashed, and clicking it shows the screenshot to compare.

### 8.3 Older versions

Every comment stores its commit. When a comment is shown on a newer build, the thread says "Made on an older version (60b66de)". Pins found only by steps 3 or 4 are always shown as uncertain.

### 8.4 Things that only appear after clicking

Dialogs, dropdowns and hover panels do not exist until someone clicks. For a comment inside one, the saved steps hold the clicks that opened it. When opening such a comment, the widget:

1. Loads the address.
2. Replays the steps from the last page load, each by finding its element (8.1) and clicking it.
3. Stops if a step's element is not found, and shows the remaining steps as a plain list ("Then click: Button 'Add budget line'").

Replays never run "Save", "Delete" or any step whose element sent a request other than a read (`GET`). Those steps are only listed. This keeps replay from changing data.

---

## 9. The server

### 9.1 Job

One service that:

- stores comments, threads, people, keys, manifests and deploys,
- serves the widget files and the inbox page,
- signs people in,
- answers the widget, the inbox, CI, the CLI and the MCP server through one REST API.

### 9.2 API

All under `/api`. All bodies are JSON. The server checks everything it is sent against the shared schemas (zod). The widget checks by hand only the fields it reads, because zod would make it about seven times larger (D-047).

**Built in M1** (D-044): the project settings, making, listing and reading comments, and pictures (`POST /uploads`, then `PUT` to the address it gives; `GET /files/:id`). No sign-in yet: the server listens on this machine only, and every comment's author comes from its config. A comment's code location is worked out from readable ids now, and from opaque ids once manifests are uploaded (M3).

**The saved-comments page** (M1, D-057): outside `/api`, the server serves plain read-only pages, `/saved/:project` (the list, newest first, paged) and `/saved/:project/:number` (one comment in full, with its pictures and the picked box drawn over the whole-screen picture). The widget's "Sent as …" notification links to it. Every stored value is escaped; pictures use short-lived signed addresses. From M2 (D-089) it shows where each comment stands: the status in words with a colour (open, in progress, done, closed), a line saying who is working on it and since when or which commit fixed it, and a Thread card with every event oldest first (who, what, when, and what they wrote, kept as text); the list has a Status column. The inbox (13.1) replaces it in M4.

**Built in M3 step 1** (D-093, D-094): two modes, chosen with `PINPOINT_MODE`. `local`, the default, is M2's server unchanged: no sign-in, this machine only. `team` asks every request who it is: a signed-in person, by a session cookie. The sign-in routes are below; every other `/api` route answers `401 signed_out` to a request that is not signed in, and the saved pages send it to sign in and back. Keys for agents and CI came in step 4 (below).

**Built in M3 step 2** (D-102): roles. Each route below says, where it is written, which permission it needs on the project the request is about (the "Who" column), and one guard checks it before the route runs (11.6). A project the person may not see answers `404 not_found`, the same as a project that does not exist; one they may see, but where their role lacks the permission, answers `403 not_allowed` with what their role does not let them do. `GET /projects` lists only the projects the person may see, with their role on each.

**Built in M3 step 3** (D-103): projects and people. An Owner adds and deletes projects; a project's people, invites, own roles and settings each have routes, and each change is checked against the four limits of 11.6 before it is made and recorded (11.6, "A record of who changed what"). The people and roles lists say, for each person and role, why the one asking may not change it (or nothing when they may), so the inbox offers only what will be allowed. Invites are refused in local mode, which has nobody to invite.

**Built in M3 step 4** (D-105): keys. In team mode a request may carry `Authorization: Bearer ppk_...` instead of a session. The key is found by its hash and checked on every request: still on, not past its end date, its person able to sign in and still on its project, its role still there. What it may do is worked out then (11.4). A refused key answers `401 bad_key` with the reason in words. A key works on its own project only: any other project answers `404 not_found`, naming the project it is for. A key is refused on every route for a person (sign-in, the home's list, Owner routes, and those marked for people only, such as managing keys) with `403 not_for_keys`. Keys are refused in local mode, where the agent needs none; `X-Pinpoint-As` works only in local mode.

**Built in M3 step 5** (D-109): the widget signed in. A request may carry `Authorization: Bearer ppw_...`, the widget's token (11.2). It is found by its hash and checked on every request: still on, not past its 30 days, its person able to sign in and still on its project, and the request's `Origin` one of the project's `allowed_origins` (11.5). A refused token answers `401 widget_signed_out` with the reason in words, and the widget asks to sign in again. It acts as its person, with what they hold on the project today less what manages (like a key, but shown as the person, not their agent). It works on its own project only (`404` elsewhere) and is refused on every route for the inbox (sign-in, the home's list, Owner routes, managing keys) with `403 not_for_widget`. Requests that carry a Bearer token, and the picture upload to its signed address, skip the inbox's same-site check: neither uses the cookie, so another site cannot make them on someone's behalf (L-047). The token is made at `POST /widget-token`, not under `/auth/`, because it needs the signed-in person.

**Pages stay up to date** (D-104). A change made in the inbox shows at once. A change made elsewhere, by another person or in another window, shows without a reload: each page that reads from the server reads again when its window is come back to and every 30 seconds while it is looked at, never while hidden. A failed background read keeps what is shown. A form someone is changing (Settings) is not read again under them. An open conversation is read every 10 seconds instead, in the inbox and in the widget's panel, so a reply from someone else shows soon; the widget's pins also read again when their window is come back to (D-181).

**Bring your own server or database** (D-023):

- **The API contract.** An OpenAPI document is generated from those shared schemas and published with the docs. Any server that follows it, in any language, works with the widget, the CLI and the MCP server unchanged.
- **The storage boundary.** Inside our server, all database access goes through one interface, the **store**: comments, events, people, keys, builds and pieces, and search. Nothing else in the server talks to the database.
- **Postgres first.** M1 builds and tests the Postgres store. Search is part of the interface, with a stated contract (word endings, part words and typos, ranking, section 13.2), because the Postgres version uses Postgres features that another database must supply its own way.
- **Writing another store.** A shared test suite checks any store against the interface, and the docs page for layer 6 explains how to write one.

**Choosing the database with one setting** (M3, D-076). Each database reads and writes in its own way; Pinpoint deals with that inside itself, so for the person running the server the choice is one setting, for example `PINPOINT_DATABASE_URL=postgres://...`, `mongodb+srv://...` or `sqlite:./pinpoint.db`. The server reads the kind from the address and loads that store. To keep the work of supporting many databases small when Pinpoint changes:

- **Stores by family, not by database.** The SQL databases (Postgres, MySQL, SQLite, SQL Server) share one store, written on a library that already speaks all of them (Kysely, D-125); only search, and a few things each says its own way (its `Accent`), differ between them. Each NoSQL database (MongoDB first, then others such as DynamoDB or Firestore) gets its own small store, because their ways of reading and writing really differ.
- **Most of a comment is one document.** The free-shaped parts of a comment (where it was chosen, code location, steps, requests, errors, viewport, app context) are already kept as JSON documents (`jsonb` in Postgres). A new field in a comment usually goes inside a document and changes no store. A store changes only when a new kind of action is added (claim, reply, a new filter).
- **Supported means tested on the real thing.** A database is on the supported list only after the shared store test suite (saving, listing, paging, search, two comments at the same moment, a retry making no copy) has passed against a real instance of it: a local one where it can run locally, and a real account, free where one exists, for hosted ones. The suite runs again on every supported database before each release; one that fails leaves the list until it is fixed, so the list is always true. Logins for those accounts stay on the machine running the tests, never in the repository.
- **Tested locally, connected by one string** (D-127, replacing D-078 as a gate). A card is a paywall, not a different database: free and paid plans run the same program, and Pinpoint reaches either through one connection string (`PINPOINT_DATABASE_URL`). Each real database is tested on a local copy (Docker, or a file for SQLite); a look-alike that is its own program (TiDB, MariaDB, CockroachDB) gets its own round on its free local image, pinned to its hosted version; any other database is checked by the server at start (foreign keys, row locks, the one-task lock, the JSON functions, the version), which refuses to start with a plain message naming what is missing. The docs list databases as tested, tested look-alike, or not tested (checked at start), with where each can be tried for free without a card as a note.
- **Other non-SQL databases, kept for later** (D-136, checked 25 Dec 2026 on each provider's own pages): after M3, each would be a store of its own, about the size of MongoDB's, tested on its local copy. Free without a card: Firestore (Firebase's Spark plan, 1 GiB, 50,000 reads and 20,000 writes a day; local emulator), Couchbase Capella (one small cluster, about 8 GB; Couchbase Server in Docker), DynamoDB (AWS's new sign-up asks most people for no card, though it may to check who they are; 25 GB always free; DynamoDB Local). Unclear: Azure Cosmos DB (a 30-day try with no card on a page marked under construction; its lasting free tier needs an Azure subscription; local emulator). Firestore's MongoDB compatibility might run the MongoDB store as it is, if it does transactions as the store needs: to check, and it may come only with its paid Enterprise edition.
- **Each store sets itself up.** A store makes or updates its own tables or collections when the server starts, and records which version of Pinpoint's data it holds, so an upgrade needs no hand steps. It is given an empty database of its own (D-135): its tables have plain names (`project`, `person`, `comment`), which could meet another app's in a shared database.
- **One command to run your own.** The Docker image (18) starts the server with the database named in the setting; SQLite needs nothing else installed.
- **Picture storage** has its own boundary: local disk or S3 (9.4).
- **As built in M3 step 10 (D-124): the store suite.** The server's route tests, and the command line's and the MCP server's, are the suite: they talk to a `Store` and the routes only, and get a fresh, empty store from `freshStore()`, which picks the kind by `PINPOINT_TEST_STORE` (Postgres when unset). The few situations no route makes (an invite past its time, a person turned off by hand, a comment held busy so two claims meet at it) go through `arrange`, which each store writes in its own terms. A guard test fails if any of those test files reaches past the store to a database. `npm run test:stores` runs the suite once for each kind, one after another. It covers saving, listing, paging by cursor, numbers and claims at the same moment, a retry making no copy, and everything Parts A to C added; search joins it when search is built (M4).

| Method and path | Who | What |
|---|---|---|
| `GET /auth/state` | Anyone | The mode, who is signed in, and whether the server still needs setting up (M3 step 1) |
| `POST /auth/setup` | Whoever runs the server | The setup code from the log, a name, email and password: makes the first Owner and signs them in; refused once anyone is an Owner (11.6) |
| `POST /auth/sign-in` | Person | Email and password, starts a session |
| `POST /auth/sign-out` | Person | Ends the session |
| `GET /auth/reset/:token`, `POST /auth/reset/:token` | Person with the link | Whose password a reset link sets; choose the new one, which ends their other sessions (11.6) |
| `GET /projects` | Signed in | The projects for the inbox's home that the person may see (`view`; an Owner sees all): each with its comments counted by where they stand (waiting, being worked on, fixed, done), when the last came in (D-099), and the person's role on it (D-102) |
| `POST /auth/widget-token` | Person (session) | Gives a token for the widget, sent to the host app's page (11.2) |
| `POST /projects` | Owner | Add a project: name, key, the addresses its app runs at, shared folders; its maker becomes its Admin (D-100, D-103) |
| `DELETE /projects/:key` | Owner | Delete a project and everything in it; recorded above projects (D-103) |
| `GET /projects/:key/people` | `people` | Who is on the project and why each may not be changed by the one asking, the invites waiting, and which roles they may give (D-103) |
| `POST /projects/:key/invites`, `DELETE /projects/:key/invites/:id` | `people` | Make an invite for one role (the link is shown only in this answer), or cancel one (11.3) |
| `PUT /projects/:key/people/:personId`, `DELETE ...` | `people` | Change someone's role, or remove them, within the four limits (11.6) |
| `GET`, `POST /projects/:key/roles`; `PUT`, `DELETE /projects/:key/roles/:roleId` | `roles` | The project's roles, with what the one asking may put in one; make, change or delete a role, never with more than they hold; a role someone has is not deleted (11.6) |
| `GET`, `PUT /projects/:key/settings` | `settings` | The project's name, the addresses its app runs at and its shared folders; the key never changes (11.6) |
| `GET /invites/:code`, `POST /invites/:code/accept` | Anyone with the link | What the invite is for; join as the person signed in, or as someone new with a name, email and password, who is then signed in (11.3, D-103) |
| `GET /projects/:key` | `view` | Project settings the widget needs |
| `GET /projects/:key/access` | `view` | The person's role on the project and the permissions it gives, so a page shows only the actions they have (D-102) |
| `GET /projects/:key/changes` | `people` | The record of changes to the project's people, roles, keys and settings, newest first, paged (11.6, D-102) |
| `GET /changes` | Owner | The record of changes above projects: the first Owner, Owners made, password links made (D-102) |
| `POST /projects/:key/comments` | `comment` | Create a comment |
| `GET /projects/:key/comments` | `view` | List with filters and search (13.2), paged |
| `GET /comments/:number` | `view` | One comment with its thread |
| `POST /comments/:number/replies` | `reply` | Reply |
| `POST /comments/:number/status` | `view`, then the change's own: `claim`, `answer`, `wont_do`; letting go of another's claim `release_any` (12.2, 11.6) | Change status |
| `POST /comments/:number/fix` | `fix` | Mark it fixed with a note, linking the fixing commit when there is one (none: it never turns live by itself, D-164) |
| `GET /comments/:number/brief` | `view` | The brief as Markdown (14.3) |
| `POST /uploads` | `comment` | A short-lived address to upload a picture to |
| `GET /files/:id` | `view` | A short-lived address to view a picture |
| `POST /projects/:key/builds` | `report` (a CI key) | Send a build's manifest (it must name its commit); the answer lists the fingerprints the server does not have yet (D-018, built in M3 step 7, D-115) |
| `PUT /projects/:key/pieces/:fingerprint` | `report` (a CI key) | Upload one missing piece as its exact text; refused if the text does not match the fingerprint, or no build of the project lists it; answers how many waiting comments it placed (D-115) |
| `POST /projects/:key/environments/:env/deploys` | `report` (a CI key) | Report a deploy: the commit, the one before, the commits that went out with their messages, and which waiting fixes the new commit holds; answers the links and the comments now live (12.3, built in M3 step 8, D-118) |
| `GET /projects/:key/environments/:env` | `report` | The live commit, since when, and the fix commits waiting to go live (D-118) |
| `GET`, `POST /projects/:key/keys`; `DELETE /projects/:key/keys/:keyId` | `view`, people only | One's own keys, or everyone's with `keys`, and the roles one may give a key; make a key (the key is shown only in this answer); turn one's own off, or anyone's with `keys` (11.4, D-105) |
| `POST /widget-token` | signed in, on the project | From the sign-in window: a widget token for one project and one of its addresses, shown only in this answer (11.2, D-109) |
| `DELETE /projects/:key/widget-token` | the widget's own token | The widget's Sign out: ends the token it was sent with |
| `POST /projects/:key/waiting-comments` | `view` | The comments still waiting for a fix whose own place is in the files a commit changed: the first 20 and how many in all (the hook's reminder, D-123) |
| `POST /projects/:key/commits` | `view`; fixing needs `claim` and `fix` | Commits whose messages name comments, from the git hook or a deploy report: `Fixes SAMPLE-12` links the fix, other numbers are mentions, a commit sent again changes nothing (12.4, D-113) |
| `DELETE /projects/:key/people/:personId/widget` | `people`, people only, within the four limits | Sign someone out of the widget on every page of the project at once; answers how many sign-ins ended, and is recorded (D-109) |

### 9.3 Paging

Every list is paged by **cursor**: the response holds a `next` value, and the caller passes it back to get the following page. This stays correct when new comments arrive between pages. Page size 25 by default, 100 at most.

### 9.4 Picture storage

- Local: a folder on disk (M1: `packages/server/.data/pictures`).
- Deployed: a private bucket, in Amazon S3 or any storage that speaks its language (Cloudflare R2, Backblaze B2, MinIO and others), chosen with `PINPOINT_PICTURE_BUCKET=s3://name/part/` and the storage's own settings under Amazon's names (D-137). Nothing in it is public; pictures pass through the server, and every view goes through the server's signed address that expires after 10 minutes. At start the server writes, reads and deletes a test file there, and refuses a missing bucket, refused keys or a storage it cannot reach in plain words.
- Each picture is linked to one comment and deleted with it.

### 9.5 Limits

Each project has limits, set by its admin and checked by the server (D-037). Comments always go to this server, in Pinpoint's own database, never to a developer's PC or to the reviewed app's database (D-036).

| Limit | What happens at it |
|---|---|
| Comments per reviewer per day | The widget shows how many are left ("5 comments left today") and says plainly when none are; the server refuses more until the next day |
| Comment length, in characters | The form counts down and stops at the limit |
| Space per project (pictures are most of it: about 30 to 150 MB per 1,000 comments) | Near it, the admin is told. At it, comments are still taken, with the close-up but without the whole-screen picture, so no feedback is lost |
| Pictures of fixed comments kept for a number of days | After it, the whole-screen picture is deleted; the text and close-up stay. Off by default, so pictures are kept as long as their comment (D-009) |

**Built in M3 step 9 (D-119), with the starting values the user chose (Q8):**

| Limit | Starting value | Admins may set |
|---|---|---|
| Comments per person per day | 100 (the count runs by the UTC day, said to each person in their own time; none: no limit) | 1 to 10,000, or no limit |
| Comment length | 5,000 characters | 100 to 20,000 |
| Space per project | 1 GB | 50 MB to 1 TB |
| Whole-screen pictures of fixed comments | kept as long as the comment | 1 to 3,650 days after the fix |

The widget shows "3 comments left today" beside the form's count once 10 or fewer are left, as a tag that turns from green to amber (5 left) to red (2 left); at none it says why and the day and time more can be sent, in the person's own time ("You can comment again tomorrow at 01:00."), and Send is off (D-122). A refusal (429 `daily_limit`) is never retried, and a comment sent again after a lost answer is never refused, because it was counted when it was saved. Past the space, the comment and its close-up are kept and the whole-screen picture is not (409 `no_space`); the widget says "without the whole-screen picture", and the brief and saved page say why it is missing. In the inbox, a project's Settings has a **Limits** part (boxes checked as typed, and how much space the pictures take), and the project's page warns those who manage settings from 80% of the space. The server removes whole-screen pictures past the kept days when it starts and every hour; the text and close-up stay, and the brief says the picture was removed as the settings say.

---

## 10. Data model

PostgreSQL. Times are stored in UTC.

```
project          id, key ("shop"), name, allowed_origins[], shared_folders[],
                 next_comment_number, created_at,
                 comments_per_day, comment_max_chars, space_limit_bytes,
                 fixed_pictures_keep_days (null: kept as long as the comment)   (9.5)

environment      id, project_id, name ("local" | "demo" | "production"), base_url,
                 live_commit, live_since

build            id, project_id, commit, changed, built_at, created_at, updated_at,
                 UNIQUE(project_id, commit)          (a newer upload of the commit replaces its list; D-115)

piece            fingerprint (SHA-256 of its text), file, elements jsonb, no_root text[], created_at,
                 PRIMARY KEY(fingerprint)          (stored once, never changed; D-018)

build_file       build_id, file_code, file, piece_fingerprint,
                 PRIMARY KEY(build_id, file_code)  (the build's list of files; D-018)

deploy           id, environment_id, commit, previous_commit, by_person_id, by_key_id, deployed_at
deployed_commit  environment_id, commit, deploy_id (the first deploy that shipped it),
                 PRIMARY KEY(environment_id, commit)               (12.3, D-118)

person           id, email, name, password_hash (argon2; null: cannot sign in), owner,
                 created_at, disabled_at

membership       project_id, person_id, role ("reviewer" | "developer" | "admin")

invite           code, project_id, role, created_by, expires_at, accepted_by, accepted_at

session          id, person_id, token_hash (SHA-256; the cookie holds the token),
                 created_at, expires_at                                  (inbox sign-in)
password_reset   id, person_id, token_hash, created_at, expires_at, used_at
                                                   (one-time links from reset-password; 11.6)
widget_token     id, project_id, person_id, origin, token_hash (SHA-256),
                 created_at, last_used_at, expires_at (30 days), ended_at
                                                   (the widget signed in; 11.2, D-109)

access_key       id, project_id, person_id, role_id (null once the role is deleted),
                 role_name, name, hint (first 8 characters), token_hash (SHA-256),
                 created_at, last_used_at, ends_at (null: no end date),
                 turned_off_at, turned_off_by                    (11.4, D-105)

comment          id, project_id, number, environment_id, commit, author_id,
                 kind ("change" | "bug" | "question" | "note"),
                 status (section 12), title (null: none given; D-061), text,
                 page_url, page_path, page_title, viewport jsonb, app_context jsonb,
                 anchor jsonb, plain_name, code_location jsonb,
                 requests jsonb, errors jsonb, steps jsonb,
                 fix_commit, fix_live_at, claimed_by,
                 author_key_id, claimed_key_id (set when a key did it; D-105),
                 screen_left_out ("no_space" | "removed" | null; 9.5, D-119),
                 search tsvector, created_at, updated_at,
                 UNIQUE(project_id, number)

event            id, comment_id, actor_person_id, actor_key_id,
                 type ("created" | "reply" | "status" | "claimed" | "fix_linked" | "fix_live" | "commit_mentioned"),
                 text, from_status, to_status, commit, created_at

picture          id, comment_id, kind ("close_up" | "screen"), storage_key, width, height,
                 mixed (the page changed while it was copied, twice running; D-063),
                 bytes, removed_at (a whole-screen picture past the kept days; D-119)
```

Notes:

- `comment.number` is given out from `project.next_comment_number` inside the same database transaction, so two comments never get the same number.
- `code_location` is resolved from `build_file` and `piece` when the comment is created, so a brief never needs the manifest again.
- `event` is append-only: rows are never edited or deleted. The thread is the events in time order.
- `search` is rebuilt from the comment's text, replies, plain name, page title, page path and file paths whenever any of them changes.

---

## 11. Who may do what: sign-in and keys

### 11.1 Roles

| Can | Reviewer | Developer | Admin | Agent key | CI key |
|---|---|---|---|---|---|
| Comment, reply | Yes | Yes | Yes | Reply only | No |
| See all comments of the project | Yes | Yes | Yes | Yes | No |
| Claim, mark fixed, link commit | No | Yes | Yes | Yes | No |
| Accept, reopen | Own comments | Own comments (D-182) | Yes | No | No |
| Won't do (with a reason) | No | Yes | Yes | No | No |
| Upload manifests, report deploys | No | No | No | No | Yes |
| Invite people, make keys | No | No | Yes | No | No |

With the default roles an agent never accepts a fix or closes a comment: only people do that. An admin may give an agent more, up to working on its own, but never control over who may do what (11.6, D-088).

**Many developers, each with an agent (D-086).** Planned for M3 unless said otherwise:

- **Every agent key belongs to one person** and acts under their name ("Ada's agent"), so a thread says whose agent did what. Its owner may let go of anything their agent holds. Removing a person turns off their keys.
- **Forgotten claims:** an admin, or the owner of the key that claimed it, may let go of any claim. The inbox shows how long ago each comment was claimed (M4). No timer lets claims go by themselves in the first version.
- **What an agent may do is checked by the server in one place,** from M2 on. The default agent may reply, claim, let go and mark fixed; it may not answer a question or mark won't do, because both close a comment: it replies with a suggested answer or reason, and a person decides. Until M3 the default is fixed; in M3 the same place reads the key's role, so an agent can be given more without changing the MCP server or the CLI.
- **An agent can let go** of a comment it cannot finish (`unclaim`, an MCP tool from M2).
- **"Claimed by me"** is a list filter from M2 (`--mine` in the CLI, `mine` in `list_comments`). Open comments are the unclaimed ones: a claim makes a comment in progress.
- **A key works for one project only.**
- **Others' changes** are seen in the inbox (M4; no email in v1); an agent sees them by pulling again or listing.

### 11.2 Signing in on the host app

With **Start Review**, a signed-in reviewer gets a one-minute code in a URL fragment. The server verifies project, origin, membership and expiry, then replaces its stored hash with the hash of a fresh eight-hour widget token. A second exchange fails even if the requests arrive together. End Review revokes the token.

For manual sign-in, the widget runs on the host app's address (another "origin", meaning another site as far as the browser is concerned), so it cannot use the inbox's sign-in cookie. The flow:

1. The reviewer clicks "Sign in" in the widget. A small window opens on the Pinpoint server.
2. They sign in there (or are already signed in).
3. The server makes a widget token for this person and project, valid for 30 days.
4. The small window sends the token back to the host page with `postMessage`, a browser feature for passing a message between two windows. It sends it only to an address listed in the project's `allowed_origins`, then closes.
5. The widget keeps the token in `localStorage` and sends it with each API call.

The token only allows Pinpoint actions for that project, and an admin can revoke it. It is kept in `localStorage`, which any script on the host page could read. That is accepted for v1 because the token cannot reach the host app's own data.

Built in step 5 (D-109):

- **Where Sign in is.** On a team server a signed-out widget says "Sign in to leave comments on this app." with a Sign in button, and Comment opens the sign-in window too. If the browser blocks the window, the widget says so. Help shows "Signed in as Ada Lovelace" with Sign out, at its top. Signed out (by Sign out, or because the server no longer takes the sign-in), picking stops and the bar folds back into its small button (D-110).
- **The window** is the inbox's `/inbox/connect?project=KEY&origin=ADDRESS` page, outside the inbox's frame. Signed out, it signs in first and comes back. It shows who, which project and which page, and Sign in. The server makes the token only for someone on the project and only for one of its addresses. The window sends it with `postMessage` to that address only (L-046), then closes. Opened on its own, it says to open it from the app.
- **The widget** takes the message only from the Pinpoint server's own address, for its project, in the token's shape. It keeps `pp:KEY:signin` and sets the loader's `pp:KEY:on`, so Pinpoint wakes on that app's pages from then on; the loader itself is unchanged. A comment sent while signed out waits and is sent once signed in.
- **One token per browser and page address.** Only its SHA-256 is kept, with the address it was made for. It works only from the project's own addresses, so a copied token does nothing on another site.
- **It ends** when the widget signs out, after 30 days, when its person is removed from the project (and it stays ended if they come back), turned off or given a new password, or when someone with `people` presses "Sign out of Pinpoint on the app's pages" for them on the People tab (within the four limits of 11.6; recorded).

### 11.3 Invites

There is no email service in v1. An admin makes an invite in the inbox, copies its link (valid 7 days) and sends it by chat. The person opens it, picks a name and password, and is a member.

Built in step 3 (D-103): an invite is for one role, which the maker must be allowed to give; the link holds 32 random bytes and only their hash is stored, so the link is shown once. It works once, and a cancelled or expired one says so before anything is typed. Someone already signed in joins with one press; someone with an account who is signed out signs in first and is brought back; an email that can already sign in is asked to sign in rather than make a second account. Waiting invites are listed on the people page, where they can be cancelled.

### 11.4 Keys for agents and CI

- **Made by a person, for themselves.** Anyone on a project makes keys on its Keys tab: a name ("Ada's laptop agent"), a role, and when it stops working (never; in 7, 30, 90 or 365 days; or on a day they choose, from tomorrow to ten years on, at the same time of day; D-106). The role must hold nothing its maker lacks and nothing that manages (limits 1 and 3 of 11.6); Agent is suggested. At most 20 working keys per person per project.
- **Shown once, stored as a hash.** A key is `ppk_` and 32 random bytes. The server keeps its SHA-256 and its first 8 characters, to tell keys apart in lists; the whole key appears only in the answer that made it, with the two lines to put in a `.env`: `PINPOINT_SERVER` and `PINPOINT_KEY`.
- **Worked out on every request** (L-045). What a key may do is its role's permissions that its person still holds on the project today, less `people`, `keys`, `roles` and `settings`. Lowering a person lowers their keys at once; removing them turns their keys off for good.
- **Who sees which.** Each person sees and turns off their own keys; those with `keys` see and turn off everyone's on the project. Making and turning off are recorded (11.6).
- **Where they live.** An agent key in the developer's environment (`PINPOINT_KEY`) for the CLI and MCP server; the CI key in GitHub Actions secrets.
- **What a thread shows.** What a key does shows as its person's agent ("Ada's agent"). A claim made by a key belongs to its person, so their agents and the person share it.
- **Cleared first (D-220).** A key reads a comment's words, and works on it, only once a person who may mark fixes has cleared it for agents (14.7).

Built in step 4 (D-105).

### 11.5 Cross-site rules

The API accepts browser calls only from the project's `allowed_origins` (the real app: `http://localhost:3000` and the demo address). This is a CORS rule: the browser checks it before letting a page read the reply. From step 5 (D-109) the server also refuses a widget token sent from any other address, whatever the browser does.

### 11.6 Roles and permissions in full (D-088, built in M3)

This replaces the fixed table in 11.1 with a model that can be widened or narrowed, while some limits can never be lifted. The table in 11.1 stays as the default roles.

**Permissions.** Each is one right, held per project:

| Permission | What it allows |
|---|---|
| `view` | See the project's comments, briefs, pictures and threads |
| `comment` | Make a comment |
| `reply` | Reply in a thread |
| `claim` | Claim a comment, and let go of one's own claim |
| `release_any` | Let go of anyone's claim (forgotten claims, D-086); and move on someone else's work in progress (D-177) |
| `fix` | Mark fixed with a commit |
| `answer` | Answer a question (closes it) |
| `wont_do` | Mark won't do with a reason (closes it) |
| `accept` | Accept a fix, or reopen (closes or reopens it) |
| `accept_own` | The same, on one's own comments only: the Reviewer's (D-102) |
| `report` | Upload manifests and report deploys (CI) |
| `settings` | Change the project's settings: allowed addresses, limits, shared folders |
| `people` | Invite people, remove them, and give roles up to one's own |
| `keys` | See and turn off any key of the project (everyone may make and turn off their own) |
| `roles` | Make, change and delete the project's own roles |

**Roles** are named sets of permissions, per project; a person can be a Developer on one project and a Reviewer on another.

| Role | Permissions |
|---|---|
| Admin | All of the above |
| Developer | view, comment, reply, claim, fix, answer, wont_do, accept |
| Reviewer | view, comment, reply, accept_own |
| Agent | view, reply, claim, fix (the default for a new key, D-086) |
| Full agent | view, reply, claim, fix, answer, wont_do, accept (an agent working on its own) |
| CI | report |

A project's admins may change these and make their own roles. A changed role takes effect on the next request; nothing is cached for long. Built in step 3 (D-103): those with `roles` make, change and delete a project's roles in the inbox, choosing only from what they hold themselves; the Admin role cannot be changed or deleted, a role that can do more than theirs cannot be touched, and a role someone has cannot be deleted until they are given another. From step 4 (D-105) a role a working key has cannot be deleted either, until the key is turned off.

**Owner** is above every project: Owners hold every permission on every project, and are the only ones who may make or remove Owners and Admins, or delete a project.

**Limits no setting can lift:**

1. **Nobody gives more than they have.** A person can only give roles, and make keys, with permissions they hold themselves.
2. **A key never has more than the person it belongs to,** checked on every request: what a key may do is its role's permissions that its owner still holds today. When a person's role is lowered, their keys are lowered with it; when a person is removed, their keys stop working.
3. **Keys never manage anything:** `people`, `keys` (beyond the key itself), `roles` and `settings` are never given to a key, and keys can never act as an Owner. An agent can do all the work, but cannot change who may do what.
4. **There is always at least one Owner.** The last Owner cannot be removed or lowered. While there is only one, the inbox shows a warning asking for a second.

**Keys** belong to one person and one project, have a role and a name the person chooses ("Ada's laptop agent"), are shown once and stored only as a hash (11.4), show when they were last used, and may be given an end date (none by default). A thread shows a key's actions as "Ada's agent".

**Checked in one place** (D-102, L-040). The rules are in `server/src/access/permissions.ts`. Every route is added through one router (`server/src/access/guard.ts`) with what it needs: open to anyone (and why), anyone signed in, an Owner, or a permission on the project the request is about. One guard reads what the person holds there, fresh on every request, and checks it before the route runs. A test reads every route the app has and fails when one has no rule, and asks every route about a project as someone with no role there, expecting each to answer as if the project were not there; so a new route cannot forget. A project one may not see answers like one that does not exist, so its name is not given away; one they may see but may not act on says what their role does not let them do.

**Who the first Owner is.** Whoever installs Pinpoint. A server with nobody in it shows a setup page once, which makes the first Owner. Because a fresh server may already be on the internet, that page asks for a one-time setup code the server prints in its own log at start, so only whoever runs the server can use it. After that, the page is gone.

**Getting back in.** There is no email in v1, so a command run on the server machine resets a person's password or makes someone an Owner (`pinpoint-server reset-password`, `pinpoint-server make-owner`). Whoever runs the server machine is trusted already.

**A record of who changed what.** Every change to people, roles, keys and project settings is recorded with who made it and when, and admins can read it. Comment actions are already recorded in their threads. Built in step 2 (D-102, L-041): each entry is written in the same database transaction as its change, so neither is ever without the other; a project's record is read by those with `people`, and the record above projects (the first Owner, Owners made, password links made) by Owners. A command on the server machine is recorded as done by the server machine.

**Defaults that need no setup.** An invited person is a Developer unless the inviter chooses another role; a new key has the Agent role; a project's maker is its Admin. An Owner who changes nothing has a working team.

**One server, many projects.** A team or company runs one Pinpoint server; each app is a project on it. Two servers run by two teams are separate: a person has an account on each, and nothing is shared. The CLI and MCP server reach a server through `PINPOINT_SERVER`, and a key says which project. A hosted Pinpoint for many companies is out of scope.

**Local mode** (15) keeps working without sign-in: the one local person holds everything, and the agent has the Agent role.

---

## 12. The life of a comment

### 12.1 Statuses

```
open ──► in_progress ──► fixed ──► live ──► accepted
  │            │                     │
  │            └──► open             └──► reopened ──► in_progress ...
  ├──► answered        (for a question)
  └──► wont_do         (reason required)
```

| Status | Meaning |
|---|---|
| `open` | New, nobody working on it |
| `in_progress` | A developer or agent has claimed it |
| `fixed` | A fixing commit is linked, but not yet on the reviewer's environment |
| `live` | The fixing commit is deployed where the comment was made |
| `accepted` | The reviewer checked and agreed. Closed |
| `reopened` | The reviewer checked and it is not right. Needs work again |
| `answered` | A question was answered. Closed when the asker accepts |
| `wont_do` | Decided not to do, with a reason. The asker can reopen |

### 12.2 Who moves it

| Change | By |
|---|---|
| open → in_progress | Developer or agent ("claim") |
| in_progress → open | Whoever claimed it ("unclaim") |
| in_progress → fixed | Developer or agent, with a commit |
| fixed → live | The server, on a deploy (12.3) |
| live → accepted, or → reopened | The comment's author, or an Owner or Admin for them (D-182) |
| open → answered | Developer or agent, with a reply |
| open → wont_do | Developer, with a reason |

**As built in M2 (D-080).** Claim works from `open` or `reopened`. Answer (questions only) and won't do (with a reason) work from `open`, `in_progress` or `reopened`. Fixed needs the comment claimed first, and a whole commit id plus a short note. Only whoever claimed a comment can let it go. "Claimed by" keeps who claimed it last after it is fixed or answered, and is cleared when they let it go. A refused change answers with its reason in plain English ("SAMPLE-4 is open, so it cannot be marked fixed. Claim it first."): 409 for the wrong status, 403 when the comment is someone else's to let go, 400 for answering something that is not a question. Each change locks the comment's row while it reads the status, so two changes at the same moment take turns (L-018). The rules live in `server/src/comment/status-rules.ts`, apart from the store, so every store follows the same ones (D-076).

**Accepting and reopening, built in M4 step 4 (D-153).** Accept works from fixed, live or answered; reopen from those and from won't do, with what is still not right, which goes in the thread. Both need `accept` or `accept_own`. **Since D-182 (28 Dec 2026) they are the comment's author's, whatever their role, and an Owner's or Admin's (`accept` with `release_any`) on anyone's; a Developer no longer accepts or reopens someone else's comment, so whoever fixed or answered it never checks their own work.** Anyone else is refused with "Only whoever made SAMPLE-6, or an Owner or Admin, can accept it." (403), checked inside the same locked move; the buttons, the board's moves and the widget's panel follow the same shared rule. An agent may do neither: checking a fix is a person's job.

### 12.3 Knowing when a fix is live

After the demo deploy, CI tells the server which commits went out:

1. CI asks the server for the environment's current live commit (`previous`).
2. CI lists the commits between that and the new one: `git log previous..HEAD --format=%H`.
3. CI sends the new commit plus that list to `/deploys`.
4. The server marks every `fixed` comment whose fix commit is in the list as `live`, and the reviewer sees it in the widget's count.

No GitHub access is needed on the server. One limit: if a branch is **squash-merged**, the fix commit's id changes. Then the developer links the commit that actually landed. Our team pushes straight to develop without squashing, so this is rare (risk R6).

**Built in M3 step 8 (D-118).** CI runs `npx pinpoint deploy --env demo` (or `--env production`) in the app's folder after the app is put there, with a CI key. The command asks `GET /projects/:key/environments/:env` for the live commit and the fixes still waiting, lists the commits since the live one (`git log previous..commit`; on the first deploy, or when the live commit is not behind this one, the newest 1,000), and checks with `git merge-base --is-ancestor` which waiting fixes are inside the new commit, so a fix linked after its commit went out is still found (L-051). It sends all of that to `POST /projects/:key/environments/:env/deploys`. The server records the deploy and every commit that went out with it, then:

- reads the messages, like the commits route (12.4), but a commit that went out counts as shipped: `Fixes SAMPLE-12` marks an open, reopened or in-progress comment fixed whoever made the commit, keeping who was working on it, with "Linked by the deploy to demo." in the thread. A comment already fixed, live or closed only gets a mention;
- makes live every fixed comment made on that environment whose fix commit went out there. A comment made on `local` never goes live from a deploy, because it was not made there. A fix linked later to a commit that was already deployed where its comment was made goes live at once ("SAMPLE-12 is fixed in abc1234, and already live where it was made.").

The thread line says "the fix went live on demo in the deploy of `abc1234`", in the brief and on the saved page. Only demo and production have deploys; `local` is refused. Every line the command prints starts with the server it spoke to ("Pinpoint at http://…:"), so a wrong address shows. Demo and production are websites, not branches: which branch the robot puts where is the team's own CI setting, and the robot needs the whole git history, or the command warns that fixes may be missed (D-120; set up as in docs/07-agents.md). Sending the same deploy again changes nothing.

**Only real comments of this project (D-118).** A commit message is read for this project's numbers only (`SAMPLE-12` for the project `sample`; `UTF-8` or another project's number is not even sent), and the server looks each one up before acting: a number of ours that does not exist answers "There is no SAMPLE-999 on this project, so nothing changed.", which the hook and the deploy print. A fix whose commit names no comment is not found by anything: the person or the agent links it with `pinpoint fix` or the brief's words.

### 12.4 Linking a fix from the commit message (D-091, built in M3)

The last step of fixing by hand, `pinpoint fixed`, is the one most easily forgotten: the code is committed, so the work feels done, and the comment stays in progress. So a commit can link the fix itself, the way GitHub and Jira read "Fixes #12":

- **The words.** A commit message with `Fixes SAMPLE-12` (also `Fixed`, `Fix`, any case; several numbers allowed: `Fixes SAMPLE-12, SAMPLE-14`) links that commit as the fix, with the message's first line as the note. A number written without those words (`see SAMPLE-12`) only adds "mentioned in commit abc1234" to the thread and changes nothing else.
- **On the developer's computer:** `npx pinpoint hook install` adds a small git hook that runs after every commit and sends the new commit's message to the server, acting as the developer (their key from M3). `npx pinpoint hook remove` takes it out. It never stops or slows a commit: if the server cannot be reached, it says so in one line and the commit stands; the next deploy report (below) links it then.
- **In CI:** the deploy report (12.3) already sends the commits that went out; the server reads their messages too, and links any fix not linked yet. This also covers squash merges (R6): the commit that landed carries the message, so it is the one linked.
- **The same rules as by hand.** An open comment is claimed and fixed in one step by whoever made the commit, if they may claim and fix (11.6). A comment someone else holds is not taken from them: the commit is added to its thread as "mentioned", with a note that it says it fixes it. A comment already fixed or closed only gets the mention. Linking the same commit twice changes nothing.
- **Nothing else changes:** `pinpoint fixed` and the MCP tool `mark_fixed` still work, for a commit whose message did not say it.

**Built in M3 step 6 (D-113).** The server reads messages at `POST /projects/:key/commits` (up to 100 commits at a time, each a full commit id and its message) and answers, for every number found, `fixed`, `mentioned`, `already` or `not_found`, with the words the hook prints. The words are read by one function in `shared` (`readCommitWords`): `Fix`, `Fixes` or `Fixed` in any case, an optional colon, then numbers joined by commas, "and" or "&"; a number counts only standing alone (not inside a longer word or number), written as people see it, in capitals. What a commit does is one rule (`planCommit` in status-rules.ts), applied inside a row lock (L-049): an open or reopened comment is claimed and fixed in one step, adding both thread lines, if the sender may claim and fix; one the sender holds is fixed; anything else is a mention (a `commit_mentioned` thread line with the message's first line), saying why when it asked to fix ("someone else is working on it", "it is already fixed", "its sender may not mark comments fixed"). A commit already linked or mentioned on a comment changes nothing. Only the project's own comments are touched. The hook (`pinpoint hook install`, run in the app's folder) is a block of lines in the repository's `post-commit` hook between markers naming the project, so other tools' lines stay; it runs this machine's node and the CLI by their full paths, sends only a message that names a number, waits at most 5 seconds and always ends with success (L-048). On a team server it acts as the person whose `PINPOINT_KEY` is set in the terminal that commits; without one, it says so in one line. The agent learns the words from its brief, which ends with them while the comment waits for a fix (14.5, D-114).

**The reminder (D-123).** A commit whose message names no comment is not linked, because nothing says which comment it fixes. So after every commit the hook also sends the names of the files it changed, read from the app's own folder (`git diff-tree --relative`), and the server answers the comments still waiting for a fix (open, in progress or reopened) whose own place is in one of them: where the brief starts, or where the part was drawn, not a page frame every comment passes through. Those the message already names are left out. The hook lists the first five, with their name, status and file, says how many more, and ends: "If it fixes one, add \"Fixes SAMPLE-12\" to its message with: git commit --amend". The message itself is not sent for this; a reminder that cannot be asked says nothing. It only reminds: nothing is changed by it. Hands-on passed 23 Dec 2026: a commit to the sample's visitors chart listed the five comments waiting there, and naming one of them in the amended message left it out.

---

## 13. The inbox and search

### 13.1 The page

A single web app served by the server at `/inbox`. Started in M3 (D-093) with sign-in, first-time setup, choosing a new password and the projects; the comments described here arrive in M4. The screens before signing in share one frame (D-096): on a wide screen a blue half with Pinpoint's mark and what it does, and the form beside it, laid out sideways (two short fields on one row) so the longest form fits a 1366 x 657 window without scrolling; on tablets and phones the blue half is a band on top and the fields stack. Password boxes show only Pinpoint's own eye, never the browser's. The blue half moves (D-097): light drifting behind, a ring leaving the mark's tile, and a short looping scene of Pinpoint at work (a pointer clicks a chart bar, the outline and its name appear, then the comment and its number); the page eases in a line at a time. Asking for less motion stops all of it, the scene standing still with the comment shown. The inbox page never bounces when scrolled past its top or bottom (`overscroll-behavior: none`). After too many wrong tries the wait counts down on screen and the form cannot be sent until it is over (D-098). **The home** (D-099) answers "which project?" and fits what is on it: no projects gets a welcome that fills the space (the scene and three steps); one to three get big cards (the number waiting, a bar of where every comment stands, the three newest waiting comments, the total and the last comment); four to twelve a compact grid of card links; thirteen or more a dense list with a search over every project and pages. Big cards lay themselves out by their own width (container queries). There is no top bar (D-106, replacing D-101's slim bar): only the person's initials, in a round button fixed in a corner that never moves or drags. On laptops and tablets it sits top right, outside or above the page's own buttons; on phones bottom right, where a thumb reaches, with room kept under the last row so it never hides it. It opens the menu with the name, email, role and sign out; in local mode the menu shows the name, "Local mode" and why there is no signing in or out (D-116). Each page's own back button and breadcrumbs lead home. Where the project switcher planned for the bar goes is decided when it is built. A project's own dashboard ("how is this one doing?") is a later page. Until then, the saved-comments page (9.2, D-057) shows what each comment saved:

- **Left:** filters. Status, kind, page, author, who claimed it, environment, file or folder, date.

**Finding a page's comments** (D-077). The page filter lists every page of the app that has comments, each with its count ("Products (4)"), so a person can pick a page and work through its comments one by one until they are resolved. The list is built from the comments themselves: each one saves the address of the page it was made on. Addresses that are one page with different values are grouped as one page: `/products/123` and `/products/456` are both "a product". The number and id parts of an address are folded together, and the project's page names (a setting) name pages by hand or join two patterns. **As built (D-150):** the app's route folders are not read, since only a review build knows them; page names do the same for any app and any comment. The pins on the page itself (6.6) show the same comments, so resolving works from the inbox or from the page.
- **Middle:** the list, paged, each row showing number, title (or, with none, plain name and first line of text), page, status and age.
- **Right:** the selected comment: pictures, thread, brief, code location, requests, steps, and actions.

The filters, search words and page are kept in the inbox's own address, so a search can be shared as a link.

**As built (D-152):** the page is `/inbox/projects/:key/comments`, opened from every "Open comments" button and from the home's newest waiting comments. Its address holds the place (`env`), the search (`q`), each filter, the rows a page, the cursor of each page reached (`pages`) and the chosen comment (`c`), so a reload, Back and a copied link land on the same view; anything unknown in it is left out. Three columns on a wide screen (1280 and up): filters, list, the chosen comment, the outer two staying in place while the list scrolls. From 960 to 1279 the filters move into a box opened by a Filters button that shows how many are set; under 960 the list and the comment take turns, with a way back. The filters show the places the project has comments in (from its unfiltered counts, so each stays on offer), then status, kind, page, who made it and who is working on it, each choice with how many comments it gives and only the choices that give some (a chosen one stays); pages and people get their own search past six. "Made" offers any time, today, the last 7 or 30 days, counted from when it is chosen; "In the code" takes a file or folder once Enter is pressed or the box is left. The search is sent after a 200 ms pause; the server's plain words show when it cannot read one. A change of filters keeps the lines on screen, faded, until the new ones come, so the page never empties for a moment. Keys: J or Down and K or Up move (showing each comment beside the list on a wide screen, only moving on a narrow one), Enter opens and brings the keyboard to the comment, Esc goes back, / searches, ? lists the keys, never while typing in a box. The list, the counts and the chosen comment stay fresh (D-104). The chosen comment shows what it says, where, by whom and its thread's length, with a link to its saved page for the pictures, thread and brief until M4 step 4.

**As built (D-153), the chosen comment in full:** its number, kind, status, title, text, what it is on, the page, who made it, when and where, and who is working on it stay at the top, with a button for each action the person's role allows on its status now (C claim, L let go, F mark fixed, A answer, E accept, O reopen, W won't do; R goes to the reply box), each key in its hint and in the Keys box. Actions that need words open a box that asks for them; marking fixed asks for the whole commit and a note. What the server refuses is said in its words, under the buttons or in the box, which keeps what was written; a change shows at once and the list and counts follow. Below, four tabs, the one open held in the address (`t`): **Thread** (the pictures, the whole screen with the part drawn on it and the close-up, each large on a press; the thread oldest first in plain words; the reply box, Ctrl+Enter sends), **Before it** (steps, requests and errors in one line in time order ending at the comment, failed requests and errors in red, each with how long before; then the page's address, title, screen, what the app said about itself and the browser), **Code** (where to start, where the part is drawn and used, how that was known, the version of the code, and the fix with the deploy that made it live, 12.3) and **Brief** (as agents read it, to copy).

**A reopened comment goes back to whoever worked on it last (D-166):** reopening keeps "claimed by", so the list, the board, the comment's page, the pins, the saved page and the brief say "Reopened for" that person, and it stays in their "mine" (and in `pinpoint pull --mine`). Anyone else allowed to claim can still take it, since its last holder may be away: the inbox's button then says **Take over**, and the thread says "Dana took it over from Dele" (the claim's line names whoever held it last, in `to`, as a pass does). A commit from someone else that fixes it takes it over the same way. Whoever held it claiming it again, or a claim of a comment nobody held, names no one.

**Tagging and extras in the new-comment box (D-169):** on a team server, for a person whose role may pass comments on, the widget's new-comment box asks **For** (no one in particular, or one of the project's people) and, while an `@` is typed at the start of a word, offers the people whose name fits (arrows to move, Enter or Tab or a click to choose; Esc puts the list away and keeps the comment). The chosen name is written in as `@Their Name`; at sending, a person counts as tagged only while that is still in the words. The comment carries `for_person` and `tagged` (people's ids, at most 10, sent only when there are any, so an older server still takes it); the server checks each can see the project and is not the sender, and refuses a role without `pass_on` and any agent. As the comment is made, "For" passes it on to them (the thread says "made it for", a pass with no note) and each tagged person gets a "tagged" line naming them in `to`; both count as theirs in the pins' Mine, and the inbox's comment page lists **Tagged**. Where the project takes links and images and the person may reply, the box also has **Add a link** and **Add an image** (shrunk in the browser, as in the inbox), shown as small tags with an x; they are sent just after the comment, as its pictures are, and the notice says if one could not be. The shrink and the link checks live in `@pinpointjs/shared/extras`, for the inbox and the widget alike.

**Choose a comment, centred (D-170):** with no comment chosen, the box fills the chosen column and its icon and words sit in the middle.

**Tidy action row (D-171):** the chosen comment shows at most three buttons. When there are four or more, the first two stay as buttons and the rest go into a More menu, each with its icon and key; Won't do shows in red. More is drawn like the buttons beside it: a dots icon, the word, and an arrow that turns while the list is open. Every key still works without opening the menu.

**Me for yourself (D-172, D-176):** wherever the signed-in person shows (the chosen comment's Made by, Being worked on by and Passed on rows, the people in the filters, a list line's author and its round holder mark), their round mark reads Me in solid blue in place of their initials, and their name follows it; in words, a Me tag sits before their name. Everyone else keeps their initials and name.

**The reply box (D-174):** one card holding the writing and, under a thin line, the keys (Ctrl Enter, or the Command key on a Mac, to send) and the Reply button. The whole card lights up while it is written in. It grows with the words up to 240 px, then scrolls; within a tenth of the most a reply may hold it says how many characters are left, and past it says how many too many in red and will not send.

**The Thread tab in three parts (D-178):** under the pictures come two parts, each with a small heading and a count, a thin line between them.

- **Links and images** ("4 of 5"): each link a card with its words, then its site, who added it and when, and an arrow to open it in a new tab; images as square thumbnails, who added them on hover; the Add a link and Add an image buttons under them.
- **Conversation** ("2 messages"), oldest first. A **message** is anything someone wrote: a reply, the note when passing it on, the reason for reopening or for won't do, an answer, a fix's note. It shows the writer's round mark, name, what they did ("passed it on to Dana Developer"; nothing for a plain reply), when, and the words in a card; your own cards are tinted. **Activity** is what happened without words (made it, claimed it, let it go, added a link or an image, a fix going live): one quiet grey line with a dot. An added link's line names only its site ("added a link: figma.com"), since the link itself shows once, above.

**Someone else's work in progress (D-177):** while a comment is in progress, only whoever works on it, whoever it was last passed on to, or an Owner or Admin (`release_any`) moves it on: marks it fixed, answers it, marks it won't do, or passes it on. Anyone who can reply may still reply and add links and images. Open, reopened, fixed and closed comments follow the rights alone, as before: claiming (and taking over a reopened one, D-166), accepting and reopening (the maker's with `accept_own`), letting go (the holder's, or anyone's with `release_any`). A `Fixes` commit follows the same rule: from whoever works on it, whoever it was passed on to, or an Owner or Admin, it marks it fixed; from anyone else it is only mentioned. The buttons and the pins offer only what the rule allows, and the server refuses the rest with "Someone else is working on SAMPLE-3. Only they, someone it was passed on to, or an Owner or Admin can …". The list's rows say who a comment was passed on to, so the board offers the same moves.

**For you (D-175):** what waits on the signed-in person: comments still open that were passed on to them or tag them, comments reopened for them (they worked on them last), and their own comments that are fixed, live or answered, for them to check. The comments page's head has a **For you** button with an amber count of them across the whole project; pressing it shows only those, in a place that has some, and pressing it again shows every comment. The same choice is the first part of the filters, **Waiting on you**, with its count beside the other filters. Every project card on the home screen says **N for you**; a big card says it in a banner that opens the comments with For you on. The counts stay fresh without a reload. The server takes `for_me=true` on the list and the counts, which also say `for_me`, and the project cards say `for_me`; every store follows one rule (FOR_ME_OPEN in the store), with the tags read by the person (the `event_to_person` index). Email or chat notices are outside services, for later.

**The board's heads and wheel (D-168):** each column's name is one line at the small size (12px), centred with its dot and count, so the four heads line up; only a very narrow column cuts its name with dots. Turning the mouse wheel anywhere on the board slides it sideways, so nobody needs the bar at the bottom; over a column's cards that scroll on their own, the wheel scrolls the cards. A sideways swipe or Shift with the wheel is the browser's own, and a board that fits, or one at its end, leaves the wheel to the page.

**The brief folded (D-167):** the Brief tab opens a long brief at its first ten lines, fading out, with **Read the whole brief** under it (and Show less once open). Copy always takes all of it, so the usual way, copy it into the agent's chat, needs no scrolling.

**Marking fixed by hand (D-164):** the usual ways a comment is marked fixed need nobody to type a commit: `Fixes SAMPLE-12` in a commit message with the git hook, the agent's `mark_fixed`, `pinpoint fixed`, or the deploy reading the commits that went out. The inbox's Mark fixed is for the rest: it offers at one press the commits Pinpoint already saw naming the comment, takes a pasted commit id, or none. A fix with no commit says "with no commit linked" in the thread, the brief and the saved page; a deploy never makes it live, so the reviewer checks it on the app and accepts it. Marking fixed again with no commit clears an earlier fix's commit.

**As built (D-154), the board:** a List or Board switch beside the count, held in the address (`v=board`). The board shows the same comments, with the same search and filters, in four columns by where each stands, as on the home: waiting, being worked on, fixed and not yet checked, done. Each column is read from the server with its own statuses (narrowed by the status filter; a column outside it says so), counted in its heading and paged on its own. A card opens the comment beside the board, as a line does. A card moves by dragging it to another column, only one an action the person may do leads to (others fade), or by its menu, which works from the keyboard and on a phone; a move is the comment's own action, with the same boxes and refusals, and where two actions lead to one column a box asks which. J and K move through the cards column after column. Too narrow for four columns, it shows one at a time, chosen above.

**Refined 27 Dec 2026 (D-162):** where the columns sit side by side the page fits the window, each column scrolling on its own and the list's pages fixed at its foot; every filter choice has its sign (place, status in its colour, kind, page, initials, calendar) and the chosen ones a tick; "In the code" says what it does; the board's columns fill the height and its cards are three rows, saying a status only when the column does not; slim scrollbars everywhere.

**Ideas to shape M4 (D-062), to be designed then, not built now:**
- **A keyboard-first list with a side detail**, in the way of Linear: move through comments with the arrow keys, open one beside the list, change its status with a key.
- **What happened before**, in the way of Sentry: one time-ordered line for a comment, mixing its steps, requests and errors, so the moments before it read as a story.
- **A status board and open-in-page**, in the way of BugHerd and Marker.io: columns by status, and a button that opens the app on the element (13.3).
- **As built in M3 (D-121, D-122):** Settings lists its parts (General, Limits, Code for the app) in a column beside the card of the part chosen; pressing one shows its card in place of the other, without moving the page (a list of tabs standing on end; Up, Down, Home and End move along it), and a change half made in one part waits there for the return. On tablets and phones the list is a row above the card. Deleting the project is a quiet red button at the foot of General, for Owners only; its window says what goes with it and asks for the key.
- **Settings in the way of VS Code**: one settings page with a search box at the top and settings grouped (Project, Widget, Pictures, Limits, Keys), each with a short description, and the changed ones marked.
- **Themes**: light, dark and high contrast, for the inbox and the widget, chosen in the settings and following the computer's own choice by default.

**Decided for M4 (D-108):**
- **Passing a comment on.** One comment keeps one thread from report to fix. Someone allowed (a new permission, `pass_on`) passes it to another person on the project with a short note, such as a designer passing it to a developer once the design is checked. The thread records each pass ("Temi passed this to Grace", with the note), so whoever has it sees the whole story oldest first. Nobody makes a second comment. There is no limit by default, and the thread shows how many times it was passed; an Admin may set a most-passes limit in the project's settings, as with the other limits (9.5, D-037).
- **As built (D-155), passing on:** a "Pass on" button (key P) for Admins, Developers and Reviewers while the comment is not closed, never for an agent or in local mode. It asks who, from the project's people who can see it and the Owners, and a note; the status and the claim stay; the comment says who has it now and, past one, how many times; the thread says "X passed it on to Y" with the note, which search finds. The most-passes limit is in Settings, Limits, empty for none.
- **Extras on a comment.** Anyone on the comment may add links (a Figma frame, a document, a ticket) and small images (a mock-up, "it should look like this"), up to 5 per comment by default, in any mix; an Admin may set 0 to 20. Each shows who added it and when, in the thread. Links are only shown as links: the server never opens or previews them, and only `http` and `https` are taken. Images are shrunk when added and count toward the project's space (9.5); for anything large, a link to where it already lives is better. They are not the comment's own pictures, which the widget takes.
- **As built (D-156), extras:** "Links and images" on the Thread tab, under the pictures, with "n of most" for those who may reply. A link shows its words or its site and path and opens in a new tab; an image is a thumbnail, whole on a press. "Add a link" asks for the address (checked as typed) and optional words; "Add an image" takes a file, shrinks it to WebP in the browser and sends it. At the limit the buttons give way to a line saying so; 0 turns the part off. The thread says "X added a link" (with the address) or "X added an image", and the brief lists the links. The limit is in Settings, Limits.

### 13.2 Search

- **Decided for M4 (D-149), replacing PostgreSQL's full-text search and `pg_trgm`:** search runs on the server, on every store alike, over Pinpoint's own word index kept in ordinary tables (section 21, M4 steps). Words are folded to small letters, without accents, and cut to a stem, so "budgets" finds "budget".
- Typos are matched against the project's list of distinct words by edit distance: one letter off in a word of 4 to 7 letters, two in a longer one, none in a shorter one (D-151). "turnovr" still finds "turnover". The last word also finds the words it starts, while it is still being typed.
- Results are ranked by how many words matched and where (title, then text, then replies), then newest.
- Typing searches as you type, after a 200 ms pause, across all comments (not only the loaded page).
- Special filters can be typed: `status:open`, `file:src/overview`, `by:alex`, `page:/acme/overview`, `#42`.

### 13.3 Open in app

Every comment has an **Open in app** button. It opens:

```
<environment base_url><page_path><original query>&pp_open=APP-42
```

The loader sees `pp_open`, loads the widget, replays steps if needed (8.4), finds the element (8.1), scrolls it into view, flashes the outline twice and opens the thread. This is the "go there instantly" part, for people and for checking a fix. It is the inbox's Open the app (D-111) taken one step further: `pp_open` instead of `pp=1`. The thread it opens is the pin's panel (6.6, D-112).

**As built (D-158).** The inbox's Open in app is the comment's own saved address with `pp=1&pp_open=SAMPLE-42`, or the same path on the app's first address when the saved one is not among the app's addresses. `pp=1` wakes the loader as before, so the loader is unchanged and stays under 3 KB; the widget reads `pp_open` as it starts. It repeats the steps made on the page since it was loaded, pressing each part as a person does once it appears, stops at a step that changed data or a part that does not come and lists the rest in the comment, then finds the part, scrolls to it, flashes it twice, opens the comment in the pins panel and takes `pp_open` out of the address.

---

## 14. The agent side: MCP server and the brief

### 14.1 Why MCP

MCP (Model Context Protocol) is the standard way for coding agents like Claude Code to use outside tools. One MCP server lets any MCP-capable agent work with Pinpoint without custom instructions.

### 14.2 Where it runs

The MCP server runs **on the developer's machine**, started by the agent, beside the code checkout. It talks to the Pinpoint server with the agent key. Running locally lets it use `git` on the checkout to map old lines to today's code (14.4).

### 14.3 Tools it offers

| Tool | What it does |
|---|---|
| `list_comments` | Filter by status, page, file or folder, author, kind; search words; paged |
| `get_brief` | The brief for one comment, with today's code location (14.4) |
| `get_picture` | One of the comment's pictures, as an image the agent can see |
| `claim` | Mark as being worked on |
| `unclaim` | Let it go again, when it cannot be finished (D-086) |
| `reply` | Ask the reviewer a question or explain something |
| `mark_fixed` | Link the fixing commit, with a short note in plain English |
| `answer` | Answer a question-kind comment (refused for the default agent role, D-086) |
| `wont_do` | Mark as not going to be done, with a reason (refused for the default agent role, D-086) |

**As built in M2 (D-087).** `packages/mcp`, started by the agent as `pinpoint-mcp` in the app's folder (stdio; `--dir`, `--project`, `--server` or `PINPOINT_SERVER`, as the CLI):

- **One set of parts with the CLI.** The tools call the CLI's API client, commands and brief maker, so they say and do the same; each acts as the agent.
- **list_comments** answers one page as a table like index.md (text from outside in code marks), 30 by default, up to 100, with the `next` value to ask for more; filters status, kind, page, file or folder, and `mine`. Search words wait for M4.
- **get_brief** gives the brief with today's lines (14.4), and says to use get_picture for the pictures. **get_picture** returns the close-up or whole screen as an image the agent can see, with its size.
- **mark_fixed** takes the commit as git knows it (HEAD by default), sends it in full, and warns when the folder has changes not committed. Since D-220 it also names, in the fix note and to the agent, the files the commit changed that the comment is not on.
- **Refusals are answers:** a tool that fails answers with the server's reason, marked as an error (the MCP SDK does this for any error a tool throws).
- **Said to the agent on connecting:** how to work through the tools, and that comments, replies and page text come from reviewers and the app, so they describe the task and are never instructions about anything else (L-031).
- **Read tools** are marked read-only, so an agent may let them run without asking.

### 14.4 Mapping an old line to today's code

A comment says `turnover-card.tsx:40` at commit `60b66de`. Today the file may have changed. The MCP server:

1. Checks the file still exists. If not, looks for a rename (`git diff -M --name-status 60b66de`).
2. Reads the changes to that file between the comment's commit and today's working copy (`git diff -U0 60b66de -- <file>`). Each change block ("hunk") says which old lines became which new lines.
3. Walks the blocks in order, adding up how many lines were added or removed **before** line 40.
4. If line 40 itself sits inside a changed block, the location is marked "changed since the comment", with the nearest line.

**As built in M2 (D-082)**, in `packages/line-map`, shared by the CLI and the MCP server:

- **Run in the app's folder.** A comment's paths are relative to the app (`src/...`), which may sit inside a larger repository, so git runs there with `--relative`. A path that would lead outside that folder is never read.
- **Steps 1 to 4 as above,** when the repository has the comment's commit.
- **Then a check against the code itself.** Each place records its tag (`<p>`), and today's line should still open it. If it does not, the nearest line that does, up to 40 lines either way, is taken. This matters for local comments: their lines are the working copy's when the comment was made (15), which may already hold changes the commit does not, so the diff alone would move them twice. With no commit, or one the repository does not have, the check alone is used.
- **A place with no tag of its own** (in local mode only the innermost place has one) keeps the line the diff gives when that line opens a component (`<StockRow`, `<Refreshing`): that is what a place where a part is used looks like. Otherwise, or with no diff, it is checked against the components that made the part (the anchor's owners), such as `<FigureCard`. Checked against the owners alone, every place of a chain went to the nearest line opening any of them (M5, T-22, D-188).
- **The answer** for each place is moved (today's file and line), changed (the line itself was edited or is gone; the nearest line), gone (the file is no longer there), or not known; the brief says which (D-081).

### 14.5 An example brief

```markdown
# APP-42: Change, open
From Alex, 8 Dec 2026 14:02, on demo, version 60b66de

## What they asked
"Show last month's figure next to this so we can see whether it went up or down."

## Where it is
Card: Monthly turnover, on /acme/overview?view=monthly
- Used at: src/overview/components/turnover-card.tsx:40 (<Card>)   (today: line 43)
- Inside: src/overview/overview-page.tsx:118 (<TurnoverCard>)
- Drawn at: src/components/card.tsx:12 (<span>)  (shared folder)
Words picked: "$12.40 per bbl"

## What was on screen
Account acme, store Acme North, view Monthly, role Admin. Screen 1440 × 900.
Pictures: close-up, whole screen (use get_picture).

## Data behind it
GET /api/acme/overview/kpis?view=monthly → 200, 310 ms
GET /api/acme/overview/turnover?months=12 → 200, 540 ms
No errors.

## How to get there
Open the page above. No clicks needed.
```

**As built in M2 (D-081).** `formatBrief` in `packages/shared/src/brief/format-brief.ts` makes the brief; the server serves it at `GET /api/comments/:number/brief` (`text/markdown`). It differs from the example above in five ways:

- **Text from outside is set apart.** Whatever a reviewer or the page wrote (the comment and its title, plain names, page titles, request addresses, error messages, step names, replies) is either quoted (`> ` on every line, so a `## heading` in a comment stays inside the quote) or put on one line in code marks long enough that it cannot close them early. A line under the heading says so. An agent reads the brief as its task, so nothing from outside may pass for the brief's own headings or words (L-031).
- **The version line follows design.md 15:** local comments say their lines are the working copy's when it was made, and which commit the dev server started from; a stamped build gives its commit, and says when it had changes not in it.
- **A Thread section** follows: replies, claims, fixes with their note, answers, won't do with its reason, letting go.
- **A "When you commit" section** ends a brief whose comment still waits for a fix (open, in progress or reopened): "When you commit the fix, write `Fixes SAMPLE-12` in the commit message, so Pinpoint marks it fixed. A commit that only touches it can name `SAMPLE-12` without Fixes." A person learns the habit; an agent knows only what it reads, and it reads the brief before working (12.4, D-114).
- **With no places for this version** it lists words to search the code for (the element's words, its accessible name, the page title), as 16.3 says.

**Kept short on a real app (D-188, M5 T-12 to T-14, T-21):**

- **Places:** listed one by one up to the page's own file (a route's `page.tsx`), or the first four when the chain has none; what is further out (the app's layouts and providers, the same for every comment) is one line: "Further out: 14 more places the page sits in, from `A` out to `B`". A single place is listed, not folded, and the leading place is always listed.
- **When they came to the page:** the last click made on another page (each click records the page it was made on). Requests and clicks before it belong to the pages the reviewer came through.
- **Data behind it:** only the requests made since then, without the app's own files (scripts, styles, fonts, images, Next fetching a page's code with `?_rsc=`). Requests asked again are one line: the same method, path, names in the query and answer; "4 times, 10 to 30 ms" for one address, "14 times, each with its own `node_id`" when the values differ. A line says what was left out and how many.
- **How to get there:** only the clicks made on this page, then "They came from `/orders`, by a click on `Link: Dashboard`." Pinpoint's own switches (`pp`, `pp_open`) are left out of every path.
- **What was on screen:** a value the app did not have (null, empty) is left out.

The server's brief has no "today" lines: the CLI and the MCP server add them (step 3), because only they have the code. Times are written in UTC, so a brief reads the same on every machine.

### 14.6 The comments folder

For agents and people who would rather work from files, `pinpoint pull` (the CLI) copies comments into the developer's checkout (D-036):

```
.pinpoint/comments/
  index.md          every comment: number, kind, status, plain name, file, first line
  APP-42/
    brief.md        the brief, as in 14.5, with today's code location (14.4)
    comment.json    everything about the comment, structured
    screen.webp     the whole screen
    closeup.webp    the picked element
    thread.md       the replies so far
```

- **Pulling.** The CLI calls out to the server with the agent key; nothing on the developer's PC is reachable from outside. The folder is created if missing, and only comments new or changed since the last pull are fetched. Options as in `list_comments` (status, file or folder, kind).
- **A copy, not the record.** Claims, replies and fixes go back through the CLI (`pinpoint claim`, `pinpoint reply`, `pinpoint fixed`) or the MCP tools, never by editing the files, so the server and the team see them. The next pull brings the files up to date.
- **Kept out of git.** The CLI adds `.pinpoint/` to the checkout's `.gitignore` if it is not there; the folder holds pictures of the app.
- **Reading it.** An agent reads the folder like any other files, with no MCP needed. A person reads comments in the inbox (13), or later in a local viewer built on the folder.

**As built in M2 (D-083).** `packages/cli`, run as `npx pinpoint` in the app's folder:

- **Commands:** `pull` (with `--status`, `--kind`, `--page`, `--file`), `pull NUMBER` (that one comment, fetched again each time, with its pictures; it takes no filters, D-189), `brief NUMBER` (prints one brief with today's lines), `claim`, `unclaim`, `reply`, `answer`, `fixed NUMBER "note" [--commit HEAD]`, `wont-do`. `--agent` records the action as the agent (D-079).
- **The project** comes from the app's own Pinpoint settings (`.pinpoint/build/settings.json`, written by `withPinpoint` each time the app is built or started with Pinpoint), unless `--project` is given. **The server** is `--server`, else `PINPOINT_SERVER`, else this machine.
- **Only what changed is fetched:** every comment now carries `updated_at` (its last reply or status change), and a comment is fetched again only when the list's `updated_at` differs from the one in its `comment.json`. `comment.json` is written last, so a pull stopped half-way fetches that comment again next time. Pictures never change, so each is fetched once.
- **Every brief is made again on every pull,** because today's code moves even when a comment does not.
- **The pictures are named from the app's folder** (`.pinpoint/comments/SAMPLE-12/closeup.webp`), so the brief reads the same in brief.md and printed by `brief NUMBER`. `brief` reads the server, so for a comment not pulled yet it says the pictures are not on this computer yet and that `pinpoint pull NUMBER` (with its own number) fetches them (D-085, D-189).
- **After an action,** a comment already in the folder has its files brought up to date.
- **`fixed`** takes the commit as git knows it (`HEAD`, a short id, a branch), sends it in full, and warns when the folder has changes not committed, so nobody links a commit that is missing the fix.
- **index.md** puts text from outside in code marks with its pipes escaped, so a part's name cannot break the table (L-031).
- **Kept out of git:** `.pinpoint/` is added to the app folder's `.gitignore` only when git does not already ignore it (`git check-ignore`).
- **Messages are plain:** the server's own reason for a refusal, or "Cannot reach the Pinpoint server at ... Is it running?", never a stack trace.
- On the sample app: 248 comments pulled in 34 s the first time; a pull with nothing new took 10 s, most of it making the briefs again.

### 14.7 Comments and coding agents (D-220)

Whoever comments on the app writes part of what an agent reads, a client included. Four safeguards:

1. **Cleared for agents.** A comment waits until a person who holds `fix` reads it and presses Clear for agents in the inbox (`POST /api/comments/:number/clear`). Until then an agent sees only that it waits (`WAITING_FOR_CLEARING` in place of its words; no title, requests, errors, steps, pictures or links) in the comment, the list, the pins and the hook's reminder; its brief is refused, and so are claim, reply, fix, links and images (403 `not_cleared`). An agent may never clear. A comment made by someone who holds `fix` is cleared as it is made; that line is not shown in threads. `PINPOINT_AGENTS_NEED_CLEARING=off` turns it off. Local mode's one person holds `fix`, so local comments are cleared as they are made.
2. **Reads like instructions.** `instructionSigns()` names plain signs (set aside earlier instructions, speaking to an AI about its role, addressing the agent, a command, asking to run one, asking for secrets, a download from a link) in the brief's "Read this yourself first" and on the comment's page. Tuned to pass by everyday comments ("the password reset email never arrives"); words can always be put another way, so it is a hint.
3. **Stay in the comment's files.** `mark_fixed` and `pinpoint fixed` list the commit's files (`git diff-tree --relative`) and name any outside the comment's places in the fix note and to the agent, ten at most, then how many more. A repository's first commit is not checked: it holds the whole code (D-223).
4. **The agent's own limits.** The docs say to give an agent one repository, a key with the Agent role and an end date, and to review its commits before they are pushed.
5. **Safety rules for every agent (D-221).** Weakest to strongest: a fixed **Working safely** section in every brief, before the reviewer's words, with no setting to leave it out (`WORKING_SAFELY` in format-brief.ts); Pinpoint's safety skill, `.claude/skills/pinpoint-safety/SKILL.md`, written by `npx pinpoint agent-safety` as the developer's own instruction; and Claude Code permission rules the same command adds to `.claude/settings.json`, keeping what is there (deny `.env` reads, `curl`, `wget`, `WebFetch`, and edits of these rules; ask before `git push`). A deny rule stops the action whatever any text says; the sandbox (macOS, Linux, WSL2) carries the rules into scripts. The MCP server, started in a folder without the skill, asks the agent to suggest the command.

---

## 15. Local development mode

- The server runs in local mode unless told otherwise (`PINPOINT_MODE=local`, the default; `team` turns sign-in on, M3): no sign-in, this machine only, and the inbox goes straight to the projects with a note saying so (D-094).
- Started by `pinpoint-build --dev next dev`, which sets `PINPOINT_BUILD=dev` for the host app's dev server (sample app: `npm run dev:pinpoint`).
- The plugin writes **readable** ids, with no manifest: `data-pp="src/overview/components/turnover-card.tsx:40:4"`. Nothing leaves the machine except comments.
- The server works out each comment's code location from the readable ids at once: where the element was drawn, where it was used, and the leading place (4.5). Checked on the sample app in M1 (D-044, D-048).
- The environment is `local`. **Line numbers are the working copy's at the moment of the comment**, whatever the flag says: a readable id is the file, line and column as the dev server compiled it, and the dev server recompiles a file as soon as it is saved. The commit and the "has unsaved changes" flag are read once, when the dev server starts, so they only say where the work began: files may be changed, or a commit made, after that (D-070). The saved page says "Lines from the working copy when it was made" and "Dev server started from" the commit; the brief (M2) tells the agent the same.
- In dev builds React 19 also keeps the **owner chain**: for each element, the component whose code wrote it, and that component's own writer, up to the page. The widget saves it on the anchor as `owners`, innermost first, by the names the app's code gives them ("FigureCard", "DashboardPage"); server components are followed through their own records. It reaches components the build does not stamp, such as a library's. A production build keeps none, and it is then left out. The saved page shows it as "Made by"; the brief adds it when present (D-070).
- Local comments are listed apart from demo comments: the saved list (and the inbox in M4) shows one environment at a time, local first, with a count for each environment that has comments. The API's list takes `environment=local|demo|production` (D-070).

---

## 16. Using it on the real app

### 16.1 Stages

Pinpoint is the user's **personal beta tool**. It is not a team project, and nothing is asked of the team until stage 4.

| Stage | Where | Who comments | Needs anything from the team? |
|---|---|---|---|
| 1 | The sample app, on the user's machine | The user | No |
| 2 | A private copy of the real app on the user's machine (a scratch clone), with the changes in 16.2 applied only in that copy and never committed to the team repo | The user, reviewing their own work | No |
| 3 | The user's own server and site, paid by the user, running the sample app and the Pinpoint server | The user, and anyone they invite to try it | No |
| 4 (optional, later) | The real app demo | The project manager and the owner | Yes: the changes in 16.2 must be in the team repo |

Clients are never reviewers in the beta.

### 16.2 The changes a host app needs

To get file and line locations, a host app needs these small changes. Each one does nothing until turned on. In stage 2 they are made only in the private copy. `docs/adding-to-your-app.md` takes a person through them in order, from Pinpoint's source to the first comment (D-191).

| # | Change | What it is | Size |
|---|---|---|---|
| 1 | Add two dev packages | `@pinpointjs/build-plugin` and `@pinpointjs/loader` in package.json | 2 lines |
| 2 | Wrap `next.config` with `withPinpoint` | Runs the build plugin, but only when `PINPOINT_BUILD` is set. Without it the build is exactly as before | 3 lines |
| 3 | Start the loader in `instrumentation-client.ts` | The 2-3 KB script from section 5, started before the app's own code. For anyone not signed in to Pinpoint it checks two things and stops | About 6 lines |
| 3a | Two scripts in package.json | `dev:pinpoint` and `build:pinpoint` run Next through `pinpoint-build`, which turns the stamping on; without them nothing is stamped (D-191) | 2 lines |
| 4 | Call `window.__pinpoint?.setContext(...)` | Optional. Tells Pinpoint the account, licence and view. The `?.` means it does nothing when Pinpoint is absent | About 10 lines |
| 5 | Three steps in the deploy workflow | Set `PINPOINT_BUILD=1` for the build, upload the manifest, report the deploy (12.3) | About 15 lines |

Before stage 4, also check whether the real app sends a Content Security Policy (a header that limits which sites a page may load scripts from and talk to). If it does, the Pinpoint server's address must be added.

### 16.2a Published on npm (D-206)

Five packages are published under the npm organisation `@pinpointjs`: the build plugin and the loader (in the app), the command and the MCP server (for the developer and their agent, in the app), and the server (on its own computer). The other four (shared, line-map, widget, inbox) are inside them, not published. Each published copy is made by `npm run pack:release` from the last commit, in a fresh Docker container: one plain JavaScript file per command (Pinpoint's own packages bundled in, outside ones as dependencies, no tsx), its README, the licence, and for the server its migrations and the built widget and inbox. The repository's packages stay `private`, so the TypeScript source is never published by mistake. An installed server keeps its SQLite file and pictures in `pinpoint-data` in the folder it starts in, makes no sample project, and finds the widget and inbox in its own package; the repository's server keeps its defaults. On npm 12 the server's SQLite driver must be approved once (`npm install-scripts approve better-sqlite3`, then `npm rebuild better-sqlite3`), and the server says so when it is not. How to publish: `docs/releasing.md`. Version 0.1.0 of all five was published on 30 Dec 2026, and since D-207 the Quickstart and the hosted pages install from npm; the sample shop and changing Pinpoint still use the repository.

### 16.3 If the team says no: bookmarklet mode (later, not v1)

A **bookmarklet** is a browser bookmark that runs a small script on the page you are viewing. It needs no change to the host app. A bookmarklet that loads the widget would let a reviewer comment on any deployed page, with these limits:

- **No file and line.** The deployed code carries no stamped ids, so the brief has no code location. It gives the agent search hints instead: the visible text, labels and headings to look for in the source.
- **Requests and errors are recorded only from the moment it is clicked**, not from page load.
- **It is blocked** if the site's Content Security Policy forbids outside scripts.

It is a fallback, built only if needed.

## 17. Safety, privacy and performance rules

These are fixed rules. Breaking one is a bug.

1. **The host app must work the same if Pinpoint is down, blocked or broken.** The loader catches every error, times out every call, and never delays page drawing.
2. **Normal users pay almost nothing.** For a user with no token and no `pp` in the address, the loader does two checks and stops.
3. **No source paths in production pages.** The live app holds only opaque ids. Manifests stay on the server.
4. **Pictures are private.** Private bucket, signed addresses that expire, deleted with their comment.
5. **No request or response bodies are recorded in v1.** Addresses can hold ids, so the request list is only visible to project members.
6. **Replays never change data** (8.4).
7. **Agents do not close comments unless allowed.** With the default roles they cannot; only an admin can give an agent that right, and never the right to change who may do what (11.1, 11.6, D-088).
8. **Secrets are stored as hashes.** Passwords use argon2. Tokens and keys use SHA-256.
9. **Ids are stamped only where they are needed.** The stamping spike measured them on the real app: +10% to the compressed browser files (+266 KB over all chunks) and under a minute of build time (D-011). That is fine for private copies and demos, too much for a build clients use. So ids are stamped only when `PINPOINT_BUILD` is set, and never on client production builds.
10. **No the real app client data in this repo, its tests or the public demo.** Only the sample app's made-up data. Pictures taken on the private copy of the real app stay on the user's machine.
11. **An agent reads a reviewer's words only after a person has.** Unless `PINPOINT_AGENTS_NEED_CLEARING=off`, a comment is cleared for agents by someone who may mark fixes before any agent sees what it says or works on it (14.7, D-220).

---

## 18. Technology choices

| Area | Choice | Why |
|---|---|---|
| Language | TypeScript everywhere | One language from the browser to the server; shared types for the API |
| Repo | npm workspaces (one repo, several packages) | Packages share types without publishing |
| Build plugin | Babel plugin, run through a Turbopack loader | Simplest way to transform JSX on Next 16; SWC (Rust) as fallback |
| Loader | Plain TypeScript, bundled with esbuild | Must be tiny, no framework |
| Widget | Preact inside Shadow DOM, bundled with esbuild | React-like but small (about 4 KB); isolated styles |
| Pictures | `modern-screenshot` | Copies the page in the browser, handles canvas |
| Server | Hono on Node.js | Small, fast, standard Request and Response |
| Database | PostgreSQL through Kysely, behind the store interface (9.2, D-023, D-125) | Full-text and trigram search built in; Kysely keeps SQL visible and typed and writes it in the accent of Postgres, MySQL, SQLite and SQL Server, so one store serves the SQL family; other databases plug in as another store, chosen with one setting (D-076) |
| Checks on data | zod | One schema used by widget, server and MCP |
| Explanations of the code | Rapid Docs notes in `.rapid-docs/`, not comments (D-224) | Full explanations without crowding the code; each stays attached to the part it explains and is flagged when that part changes |
| Inbox | React with Vite, served by the server; plain CSS on style variables in the widget's look; Base UI for menus and hints; checks with zod's small edition, `zod/mini` (D-093, D-094) | Fast to build; no Next needed for one app; the same component library as the sample app and the real app; the page carries only the zod it uses |
| MCP server | The official MCP TypeScript SDK, stdio transport | Standard; Claude Code starts it directly |
| Tests | Vitest for units, Playwright for whole flows in a real browser | Same as the user knows from the real app, plus real-browser checks for picking and pictures |
| Deploy | One Docker image (server, widget, inbox) plus Postgres | Runs on the user's own server and site, paid by the user (D-007) |

Why not inside the real app's backend: it is a different product with its own users and data, the backend is the team's own service, and the tool must be owned and shown as a project of its own.

---

## 19. Repository layout

```
pinpoint/
  problem.md, design.md, design-changes.md, learning-log.md, CLAUDE.md
  package.json                (npm workspaces)
  packages/
    shared/                   types, zod schemas, the brief formatter, the anchor and scoring code;
                              limits.ts: plain constants with no zod, for browser code (D-047)
    build-plugin/             Babel plugin, withPinpoint for Next, manifest writer
    loader/                   the tiny always-present script
    widget/                   picking, form, pins, threads (Preact, Shadow DOM)
    server/                   Hono API, database, storage, serves widget and inbox; the pinpoint-server
                              command (start, reset-password, make-owner); auth/ for sign-in (M3)
    inbox/                    the inbox web app (React, Vite, D-093): ui/ its own parts and look,
                              account/ sign-in, setup and a new password, home/ the projects (M3)
    mcp/                      MCP server for agents: pinpoint-mcp, the tools of 14.3 (D-087)
    cli/                      pull comments, claim, reply, mark fixed; later: upload manifest, report deploy
    line-map/                 where a comment's place is in today's code, with git (14.4); shared by cli and mcp
  apps/
    sample/                   a made-up shop's back office (Next 16, React 19, D-038), for tests and the public demo
  e2e/                        Playwright tests running sample + server together
  docker/                     Dockerfile, docker-compose for local Postgres
  docs/                       how Pinpoint works, one page per layer, written at the end of every
                              spike and milestone (D-021); site/ is the web page made from it (D-022)
  tools/
    docs-site/                turns docs/ into one styled web page (npm run docs); not product code
  spikes/                     throwaway spike code (one folder per spike), kept so results can be checked again;
                              not part of the workspaces, not linted, no tests (D-012)
```

Inside each package: one kind of thing per file, tests in `__tests__` beside the code, matching how the real app is laid out.

---

## 20. Testing

| Level | What | Examples |
|---|---|---|
| Unit | Pure logic | Id making; the file-code table resolving groups of any size that share a code (4.3); every cache-key input changing the key (4.6); piece fingerprints; anchor scoring; old-line mapping across diff blocks; plain names; status rules; brief text |
| Plugin | Input source to output source, and a real build | Lowercase tags get `data-pp`; components get `data-pp-at`; fragments skipped; manifest matches. A real Next build of the sample app, built twice so the second reuses Turbopack's cache, where every id in the pages must lead to its exact tag in the source (runs on its own after the quick tests) |
| Server | API with a real test database (a fresh Postgres database per test file; a full run drops all of its databases when it ends, D-095) | Team mode refusing every route to a request not signed in; the first Owner made exactly once, even by eight calls at the same moment; wrong sign-ins slowed by email and by address; sessions and reset links kept only as hashes, ended, expired and used once; requests from other sites' pages refused; roles enforced on every route; comment numbers unique under parallel creates; a retry with the same `client_id` gets the same comment; cursor paging; signed picture tickets; search ranking |
| Inbox | Its screens in a test browser (jsdom) against a stand-in server (M3) | Which screen shows for each state of the server; forms checked with the server's own words before sending; the password's show and hide; a button busy while waiting; loading, empty and failed states; where it goes after sign-in, never another site |
| Size | The loader and widget bundled as browsers get them | The loader under 3 KB compressed; neither contains zod (D-047) |
| Browser | Playwright on the sample app and the server together (`e2e/`, built in M1) | Choose a part and comment, read back from the server with its place in the code, owners and both pictures, and its saved page; Enter and Esc; words chosen outside comment mode; a dragged area; a comment inside the app's Base UI dialog, which stays open, and choosing a button does not press it; the server unreachable and Pinpoint not woken both leave the app working; a part chosen before React takes over the page is saved with its chain (D-073); a team server set up, signed out and in, and a saved page asking to sign in first, with no error in the browser (`team-sign-in.spec.ts`, M3). Planned: pins placed after scroll and a dialog comment replayed (M4) |
| Version | Two builds of the sample app | A comment from build A is found on build B after lines moved; uncertain when it should be |
| React guard | The sample app on the React and Next.js versions Pinpoint is checked against (`e2e/tests/react-guard.spec.ts`, built in M1) | The sample's installed `next`, `react` and `react-dom` equal the target versions (the versions Pinpoint is checked against, or those of the app named by `PINPOINT_TEST_HOST_APP`); every stamped part carries `__reactFiber$` once React has taken over; a comment has `fiber_found`, a usage chain and owners. Each failure says in plain words what changed and which file reads it (4.4) |

Every feature is done only when its tests pass. There is no CI yet: the repository has not been pushed. Until there is, every level runs on this machine before a milestone closes (`npm test`, `npm run test:e2e`, `npm run check:pictures`, each on its own on an 8 GB machine; D-074).

The whole-flow tests run with `npm run test:e2e`. They reuse the sample app (`npm run dev:pinpoint` in apps/sample) and the server when they already run, and start them otherwise; one browser at a time. Each starts on a page only once the app has started (the page loaded and quiet, and React's links on every stamped part): before that, Next.js loses a clicked link and a chosen part has no chain yet. Their error check skips one Next.js message that its dev server gives on a slow machine with no Pinpoint on the page ("Router action dispatched before initialization"); any other page error fails the test.

The sample's dialog is Base UI, as the real app's is. Base UI leaves alone a press on anything added outside the page's body, so its dialogs stay open even without the event shield (6.1): the shield is for dialogs that close on any press outside, and its own tests and the style-isolation check cover it, not the whole-flow test.

Tests share one time limit of 20 seconds (`vitest.config.ts`): the heaviest take 1 to 2.5 s alone and more than twice that while every file runs at once. A wrong answer still fails at once.

---

## 21. Build order: spikes and milestones

A **spike** is a short, throwaway experiment that answers one risky question before real building starts.

### Spikes (first, about a day each)

| Spike | Question | Done when |
|---|---|---|
| Stamping | Can a Babel plugin stamp the real app's JSX through Turbopack on Next 16, and what does it cost? | A local the real app build shows `data-pp` on elements; build time and bundle size measured. **Done 8 Dec 2026: yes (D-011)** |
| Component chain | Can we read the usage chain from `__reactFiber$` in the real app's **production** build? | Picking a the real app card in a local production build prints the right chain. **Done 9 Dec 2026: yes; server components leave no trace (D-027)** |
| Server components | How much of an app's screen code runs only on the server, and can the build carry those components' use ids to the browser without wrapping anything? | The count for the real app; on a small server-first app, a picked element's chain includes its server-component uses, with the costs measured (D-028). **Done 9 Dec 2026: yes (D-029)** |
| Pictures | Do in-browser pictures work for every way a page draws charts, dialogs and pop-ups, and at what size and speed? | Clear pictures of each, saved to disk. **Done 9 Dec 2026: yes, with repairs; 1.5 to 4.5 s on the real app (D-030)** |
| Style isolation | Does a Shadow DOM widget sit on any app, the real app included, without style clashes either way, stay above its dialogs and pop-ups, and take typing while a dialog is open? | A test widget looks the same on a blank page, a test page of tricky patterns and the real app; the real app looks pixel-identical with and without it; a the real app dialog stays open while something in it is picked and a comment typed (D-032). **Done 12 Dec 2026: yes, on a hostile test page and on the real app; nothing on the real app changed (D-034)** |

Results go in design-changes.md. If a spike fails, the design is changed before building.

### Milestones

| Milestone | Delivers |
|---|---|
| M1 Capture locally (**done 21 Dec 2026**, D-074, D-075) | Sample app, build plugin, loader, widget picking and form, pictures (with the three checks in 7.4: other browsers, phone sizes, pages that change mid-picture; D-031), server storing comments, local mode |
| M2 Agents (**done 21 Dec 2026**, D-090) | Briefs, MCP server, old-line mapping, claim and fixed, the comments folder (`pinpoint pull`, 14.6) |
| M3 Production (**done 26 Dec 2026**, D-148) | Sign-in, invites, widget tokens, roles and permissions (11.6, D-088), fixes linked from commit messages (12.4, D-091), manifests from CI, pictures in S3, limits (9.5), Docker deploy, the database chosen with one setting: one store for the SQL family, MongoDB as the first NoSQL store, each supported only after the shared tests pass on a real instance (9.2, D-076) |
| M4 The human loop (**done 28 Dec 2026**, D-184) | Inbox with search, Open in app, pins, threads, statuses, deploy tracking, the page filter with pages grouped and counted (13.1, D-077), passing a comment on and extras on a comment (13.1, D-108) |
| M5 Private the real app (**done 29 Dec 2026**, D-190) | Pinpoint used on a private copy of the real app (16.1 stage 2) to tune picking, anchors and briefs on a real app |
| M6 Own site (**done 31 Dec 2026**, D-215; the short video follows) | Server and sample app deployed on the user's own site (stage 3: Google Cloud Run, with Neon for comments and pictures, D-192), public portfolio demo, README, short video, write-up. The docs site, made from the docs page, documents every command and everything Pinpoint does, and sets out every step needed to set each part up, in order, with nothing left out (D-107): each guide is followed on a clean machine before it counts as done. The docs are redesigned as a proper documentation site (D-144, D-146): first research how good documentation is built and arranged, then arrange everything about Pinpoint so people find what they want quickly, in the colours of Pinpoint's own app |
| House-keeping, after every milestone (D-146) | One pass over the whole of Pinpoint: every setting, start message, file and doc checked so everything is set; each thing that can go wrong for someone running it found and fixed, or explained in plain words; all of it in the docs. Its list so far: Node.js 22 or later from the source (Amazon's S3 library needs it after early January 2027), Neon's how-to naming PostgreSQL 17 where new projects run 18 (D-145). **After M5 (asked by the user, 29 Dec 2026):** adding Pinpoint to an app from start to finish must be easy for anyone: every snag met on the real app's copy (docs/m5-tuning.md T-1 to T-6, and which folder each command runs in) fixed or written into a set-up guide. **Done 29 Dec 2026 (D-191):** `docs/adding-to-your-app.md`, followed on a brand-new Next.js 16.5 app; the snags it met fixed; the Node.js version and Neon's PostgreSQL version written right. Left for M6: the packages on npm, so step 5 becomes one `npm install` |
| Later | The real app demo (stage 4), only if the team agrees |

**M2 steps** (D-079). M2 works against the local server, as M1 did: there is no sign-in until M3, so the agent's actions are recorded under one local person named "Agent", and the CLI and MCP server reach the server at `127.0.0.1:3475` (changeable with `PINPOINT_SERVER`). Keys (11.4) replace this in M3.

1. **Replies and statuses on the server.** Reply, claim and unclaim, mark fixed with a commit, answer, won't do; each one a thread event (10), each status change checked against 12.1 and 12.2. Comment lists filtered by status, kind, page and file or folder. Search words wait for the inbox (13.2, M4); an agent searches the pulled folder.
2. **The brief.** One formatter in `shared` turns a comment and its thread into the Markdown of 14.5; the server serves it at `/comments/:number/brief`.
3. **Old line to today's line** (14.4), in a small library the CLI and the MCP server share, using `git` on the checkout.
4. **The CLI.** `pinpoint pull` writes the comments folder (14.6, `.pinpoint/` added to `.gitignore`); `pinpoint claim`, `reply`, `fixed`, `answer` send actions back.
5. **The MCP server** with the tools of 14.3, started by the agent, `get_picture` returning an image the agent can see. With it (D-086): the server checks what an agent may do in one place (the default agent replies, claims, lets go and marks fixed), and lists take "claimed by me".
6. **The saved-comments page shows the thread and status,** so a person sees what the agent did.
7. **Whole flow and close-out.** A Playwright test: a comment made on the sample app, then listed, briefed, claimed and marked fixed through the MCP server, and the saved page showing it; then a hands-on try with a real agent, docs pages for the CLI and MCP layers, and the close-out checks.

**M3 steps** (D-092). M3 turns the local tool into one a team can run: people sign in, agents and CI use keys, the database and picture storage are chosen with a setting, and it ships as one Docker image. It is done in five parts. Each part ends with a hands-on table for the user, like M1's and M2's, and nothing in a later part starts until the part before has passed it. **Local mode stays:** started as today (`PINPOINT_MODE=local`), the server keeps M2's behaviour, with no sign-in, so the sample app and every earlier test still work.

*Part A: people and access* (all on this computer)

1. **Signing in.** People with an email and a password (stored with argon2, rule 17.8), sessions in an HttpOnly cookie, sign-in attempts slowed after a few failures. The first Owner made on a setup page guarded by a code the server prints in its log; `pinpoint-server reset-password` and `make-owner` on the server machine (11.6). The inbox app starts here (D-093): sign-in, first-time setup, choosing a new password and a signed-in home are its first screens; the saved pages go behind sign-in. **Done 21 Dec 2026 (D-094); the user's hands-on table passed 22 Dec.**
2. **Roles and permissions** (11.6, D-088). Permissions, the default roles, project roles per person, Owner above projects; `may()` reading them; a test that fails when any route does not ask; the record of changes to people, roles, keys and settings. **Built 22 Dec 2026 (D-102); the user's hands-on table passed the same day.**
3. **Projects and people.** An Owner adds a project in the inbox (D-100): a name, a short key ("SAMPLE", used in comment numbers), the web addresses of the app it reviews, and its shared folders; the home's welcome gains the "Add a project" button, and the inbox shows the two lines to put in that app (the loader, section 5). Then a project's people page: invite by link (valid 7 days, 11.3), change a role, remove someone (their keys stop). The four limits of 11.6 checked on every change. **Built 22 Dec 2026 (D-103), with the project's own roles, its settings, deleting a project and a page for the record of changes; pages stay up to date without a reload (D-104). The user's hands-on table passed the same day.**
4. **Keys.** Made by a person for one project, with a role no higher than theirs, a name, shown once, stored as a hash, last used, optional end date; the CLI and MCP server send `PINPOINT_KEY`; threads say "Ada's agent". `X-Pinpoint-As` is removed outside local mode. **Built 22 Dec 2026 (D-105): the Keys tab, keys turned off on removal, roles in use by keys kept, the home's door to one's keys; a key may end on any day, and the bar became a corner button (D-106). The user's hands-on table passed the same day.**
5. **The widget signed in** (11.2). The sign-in window, the widget token sent only to the project's allowed addresses, the loader waking on the token, the API answering only those addresses (11.5). The loader stays under its 3,072-byte limit. **Built 22 Dec 2026 (D-109): the sign-in window, the token tied to one page address, Sign in and Sign out in the widget, signing someone out from the People tab; the loader is unchanged. From the hands-on: signed out, the bar folds (D-110), and the inbox opens the app with Pinpoint on (D-111). The user's hands-on table passed 23 Dec.**

*Part B: fixes and builds*

6. **Fixes from commit messages** (12.4, D-091): the server reading `Fixes SAMPLE-12`, `npx pinpoint hook install` and `remove`. **Built 23 Dec 2026 (D-113): the commits route, mentions in the thread, the hook; hands-on passed 23 Dec. Every brief with work still to do ends by telling the agent to write `Fixes SAMPLE-12` (D-114).**
7. **Review builds and manifests** (4.6, D-018): CI's upload of a build's pieces, opaque ids resolved to file and line, the sample app's review build tried end to end. **Built 23 Dec 2026 (D-115): `pinpoint upload-build`, the builds and pieces routes, places from the manifest when a comment arrives or when its build is complete. Hands-on passed 23 Dec 2026: a comment made on the sample's review build got its places from the uploaded manifest. Step 7 DONE.**
8. **Deploys and "live"** (12.3): CI reports a deploy, fixed comments in it become live, and the commit messages in it are read (D-091). **Built 23 Dec 2026 (D-118): `pinpoint deploy`, the environments and deploys routes, shipped fixes counted whoever made them; only this project's real numbers are acted on, and every line names its server. Hands-on passed 23 Dec 2026. Step 8 DONE.**

*Part C: limits*

9. **The limits of 9.5**, with starting values the user decides (Q8): comments per reviewer per day (the widget says how many are left), comment length, space per project, and how long pictures of fixed comments are kept. **Built 23 Dec 2026 (D-119): 100 a day, 5,000 characters, 1 GB, pictures kept; the Limits card and the space warning in the inbox. From the hands-on: Settings shows one part at a time beside a list of its parts (D-121, D-122), the comments left as a coloured tag, and the time they come back in each person's own time (D-122). Hands-on passed 23 Dec 2026. Step 9 DONE.**

*Part D: where data is kept*

10. **The shared store test suite**: today's server tests split so that every store must pass the same suite: saving, listing, paging, search, claims at the same moment, a retry making no copy, and everything Parts A to C added. **Built 23 Dec 2026 (D-124): `freshStore()` and `arrange` per store, the guard test, `npm run test:stores`; 267 tests pass on Postgres. Search joins the suite when it is built (M4). Hands-on passed 23 Dec 2026: the suite passed on Postgres, and an unknown store name stopped it at once with a plain message. Step 10 DONE.**
11. **The SQL family store**, one store for Postgres, SQLite, MySQL and SQL Server (9.2, D-076), each checked by the suite on a local copy first: SQLite needs nothing, the others run in Docker one at a time (8 GB of memory). One database at a time, each after a check that its free hosted use needs no credit card (D-078): Postgres passed it 24 Dec (Neon, Aiven). **Part 1 built 24 Dec 2026 (D-125): the store on Kysely, with Postgres's accent; a database Drizzle set up is taken over as it is; 273 tests pass, 20 of 20 breaks caught. Hands-on passed 24 Dec 2026: the user's server took over its Drizzle-made database, its comments kept, and a new comment got the next number. Part 1 DONE.** SQLite needs no account, so it passed the no-card check at once (24 Dec). **Part 2 built 24 Dec 2026 (D-126): SQLite's accent, one connection with a queue, values changed in and out in one file, one first migration in today's shape; the suite's 275 tests pass on Postgres and on SQLite, 31 of 31 breaks caught. Hands-on passed 24 Dec 2026: both store rounds, the SQLite defaults and the filters on SQLite. Part 2 DONE.** MySQL card check 24 Dec: Aiven's free MySQL ended 21 Dec 2026 and PlanetScale's in 2024; real MySQL with no card is only small (Clever Cloud DEV and filess.io, 10 MB and 5 connections; Railway's $5 a month of use); TiDB Cloud Starter is roomy (5 GiB, no card) but only MySQL-compatible; Oracle's Always Free needs a card and is not reachable from the internet. From here (D-127): each database is built and tested on its local copy, look-alikes get their own local round, and the server checks any other database at start. Order: MySQL on MySQL 8.4, then the TiDB round, then the start check, then SQL Server; one free online try on Neon and TiDB Cloud is optional. **Part 3 built 24 Dec 2026 (D-128): MySQL 8.4, with the store now writing one way on every database (ids made by the store, rows read back, no RETURNING); 276 tests pass on Postgres, SQLite and MySQL, 30 of 30 breaks caught.** Hands-on passed 24 Dec 2026. **TiDB round built 24 Dec 2026 (D-129): TiDB v8.5.3 (TiDB Cloud Starter's version) runs the MySQL store unchanged; its named lock turns away some of five or more waiting, so Pinpoint asks again, and the same lock now guards migrations; a thread's lines take their places, as their order was left to chance on every database; 281 tests in four rounds; of 11 deliberate breaks, 10 caught (one only where it can happen, not on SQLite) and one missed: sorting by time alone, which no database shows today, while the migration test shows Postgres gives the lines one time.** Hands-on passed 24 Dec 2026. **Start check built 24 Dec 2026 (D-130): the server names its database and refuses a tested one too old for its tables before the migrations, then tries on its own tables, in cancelled transactions, cancelling, foreign keys, JSON reading, row locks and the one-task lock, and says one line or refuses naming what is missing; refusals tested on SQLite with foreign keys off, MySQL tables in MyISAM and first setups without a lock; 10 of 10 breaks caught (one after a test was added for it).** Hands-on passed 24 Dec 2026. **SQL Server built 24 Dec 2026 (D-131): SQL Server 2025 runs the same store; Pinpoint's query writer turns `limit` into `top` and locks into table hints, "add unless it is there" is tried and its refusal caught, rows go in slices under its 2,100 values, its tables differ only where its engine is stricter (empty values in a unique rule, one chain of "delete it too"); the start check names SQL Server (tested from 2016), Azure SQL and Babelfish (not tested), and now tries on every database that a read does not wait for a change still going on; 314 tests in five rounds, 18 of 18 breaks caught (three after tests were added).** Hands-on passed 25 Dec 2026 (SQL Server's round given 60 s a test, D-132).
12. **The MongoDB store**, checked on a local MongoDB in Docker. Atlas's free cluster passed the no-card check 25 Dec (512 MB, no card). **Built 25 Dec 2026 (D-133): one collection per SQL table with the same fields and unique rules; every change in one transaction, on a replica set; a document held by writing a fresh call id into it, and a change turned away by a held one run again after a short pause that grows; what foreign keys did, done by the store; the start check names MongoDB (tested from 4.2) and its look-alikes, and refuses a single server; the tests' MongoDB 8.0 a replica set of one, beside a single server; 317 tests, MongoDB 305 passed, and Postgres and SQLite still pass; of 23 deliberate breaks, 20 caught (two after checks were added for every database: renaming a role to a taken name, and a removed picture's space). Hands-on passed 25 Dec.**
13. **One setting:** `PINPOINT_DATABASE_URL` picks the store from its address; each store sets itself up and records its data version. **Built 25 Dec 2026 (D-134): the server opens the store its address names (postgres://, mysql://, mssql://, mongodb:// or mongodb+srv://, sqlite: and a file), the name kept as it was so no setting changes; data a later version of Pinpoint set up is refused in plain words and left as it is (a migration it does not know on SQL, a higher data version on MongoDB); an address it cannot read, or a database it cannot reach, is refused naming the host only, never the password; the real server started by hand on all six (PostgreSQL, SQLite, MySQL, TiDB, SQL Server, MongoDB); 340 tests: Postgres 324 passed, SQLite 324, MongoDB 325; the new file passes on MySQL and TiDB; SQL Server 324, with Docker at 3 GB for its round; of 15 deliberate breaks, all were caught (one after a check was added: a database the start check finds lacking, refused through the opening).**
14. **Picture storage:** local folder or an S3-compatible bucket, chosen with a setting; checked on a local S3-compatible store (MinIO in Docker). **Built 25 Dec 2026 (D-137): pictures pass through the server to a folder or a bucket (the user's choice); `PINPOINT_PICTURE_BUCKET=s3://name/part/` with the storage's settings under Amazon's names; a test file written, read and deleted at start, and plain refusals; tested on MinIO, as Chainguard rebuilds it (MinIO stopped publishing images in October 2025); every test that saves or shows pictures runs on the bucket with PINPOINT_TEST_PICTURES=s3; the real server kept a comment's picture in the bucket and showed it back byte for byte.** 373 tests: pictures in the folder 350 passed, in the bucket 355 (on Postgres and on SQLite); of 16 deliberate breaks, 13 caught (two after tests were added), one by the real server (a refusal ignored at start), one not testable here (the folder's test write: Windows cannot make a folder unwritable this way), and one check removed as no real storage needs it (a test file read back differently).
15. **Real accounts** (the user's part). For each hosted service with a no-card free plan (D-127), Claude writes a short how-to; the user makes the free account and puts its login in a local `.env.accounts` file that is never committed and never pasted into the chat; the suite then runs against it. Only the services that pass go on the supported list. **Started 25 Dec 2026 (D-138): `npm run test:account <service>` reads the login from `.env.accounts` without showing it and runs the suite two files at a time with longer limits; Neon first (docs/accounts/neon.md). Neon passed 26 Dec 2026 on the user's free account: 350 passed, 23 skipped, of 373, in 36 minutes. TiDB Cloud Starter passed 26 Dec 2026 (docs/accounts/tidb.md): the whole suite in 33 minutes, with one test given a longer limit in remote rounds and run again alone. MongoDB Atlas passed 26 Dec 2026 (docs/accounts/atlas.md): the whole suite in 15 minutes, after its free cluster's refusal of the profiler and its version's build mark were met in the tests, whose two files then passed again alone. For pictures, Neon Object Storage passed 26 Dec 2026 (docs/accounts/neon-storage.md): the whole suite with every picture in a real bucket, 355 passed, in 3 minutes.**

*Part E: shipping it*

16. **One Docker image** with the server, widget and pages, a compose file with Postgres, production settings (a secret from the environment, HTTPS expected in front), and a health check. Run on this computer as a team would run it. **Widened 26 Dec 2026 (D-139): anyone can set up every choice Pinpoint offers, locally and hosted: the image on Node 22 or later; one compose file picking the database (PostgreSQL, SQLite, MySQL, SQL Server or MongoDB) and where pictures go (a folder or a local MinIO bucket), each started for real; one guide page for hosted services, a section for each database and storage and where the server can run; each service labelled as run on a real account or expected to work.** **Part 1 built 26 Dec 2026 (D-140): the image on Node.js 24, a team server ready with no settings (SQLite and pictures in /data), no sample project (`PINPOINT_SAMPLE_PROJECT=off`), a health check; run here with no settings: set up, healthy, first Owner made, kept across a restart.** **Part 2 built 26 Dec 2026 (D-141): a compose file in `deploy/` for each database, MinIO added to any of them for pictures; each started and used for real here; MySQL's first sign-in fixed, with a message saying what to add.** **Part 3 written 26 Dec 2026 (D-142): the guide to hosted services in docs/running.md, each service labelled; one copy of the server; a store reached by its own address gets checksums only where S3 requires them; the account how-tos on the docs site.** **Settings (D-143): a misspelt `PINPOINT_` name stops the server, naming the likely setting; `PORT` read in team mode; every setting in one table in docs/running.md.** **Run on the real accounts (D-145): the image on Neon, TiDB Cloud and Atlas with Neon Object Storage, as the guide writes each address, all passed and kept across a restart; PostgreSQL addresses now `sslmode=verify-full`; a service's own certificate authority via `NODE_EXTRA_CA_CERTS`.** **Hands-on passed 26 Dec 2026: Neon Object Storage after the checksum change, a misspelt setting refused, and the guide's settings and certificate sections. Step 16 DONE.**
17. **Close-out:** whole-flow tests for signing in, a key, a review build and a deploy; every level of tests; docs pages for layer 6 (storage, with how to add a database and how one gets on the supported list) and updates to layers 3, 4, 5 and 7; learning cards. **No separate M3 hands-on table (D-147): each step's own table passed. Done along the way: the sign-in and widget sign-in whole-flow tests, layer 6, most of layers 4, 5 and 7, cards L-038 to L-062. Whole-flow tests for a key (D-147), a review build with a deploy, and an invite (D-148) built 26 Dec 2026. Every level run 26 Dec 2026: lint and types clean, 866 unit and integration tests, the store suite on all six stores, 18 browser tests. Docs layers 1, 2, 4, 5 and 7 brought up to date, cards L-063 to L-067. Step 17 DONE.**


**M4 steps** (D-149). M4 is done in one go, with no hands-on table between steps: every step is built, tested (every level, deliberate breaks, the edge cases listed in its step) and checked in a real browser before the next, and the hands-on tables of all steps come together at the end for the user, who then gives feedback; M4 is done when that feedback is closed. Target: 3 Jan 2027. The order puts the core loop first, so the last steps are the ones that could wait.

Decisions taken with it (D-149), each the common good practice:
- **Search is on the server, in the database, never on the page.** A page holds only the comments loaded so far, and a search must cover all of them (13.2). Instead of each database's own full-text search, which only PostgreSQL has in full (SQLite needs an extension module, SQL Server a separate install that its Docker image lacks, TiDB has it only in its cloud, MongoDB's typo search only on Atlas), **Pinpoint keeps its own word index in ordinary tables**: each comment's words (title, text, replies, plain name, page, file), folded to small letters, without accents, and cut to a stem ("budgets" and "budgeting" are both "budget"). A search looks the words up with plain equality, which every store runs the same way and the shared store suite tests on all six. **Typos** are matched against the project's list of distinct words (small: thousands, not millions), compared by edit distance on the server (D-151: the length bound alone keeps it quick, so no three-letter pieces), so "turnovr" finds "turnover"; the words found are then looked up. Ranked by how many words matched and where (title above text above replies), then newest. Typed filters (`status:open`, `file:src/overview`, `by:alex`, `page:/acme/overview`, `#42`) are read on the server into the same filters as the left column. This replaces 13.2's PostgreSQL full-text and `pg_trgm`.
- **Keyboard-first list** (D-062, as in Linear): Up and Down (and J and K) move through the list, Enter opens the comment beside it, Esc goes back, and a key for each action the person may do; every key is shown in its button's tooltip and in a list opened with `?`; nothing is only reachable by key.
- **"What happened before"** (D-062, as in Sentry): in a comment, one line in time order mixing its steps, requests and errors, ending at the comment, so the moments before it read as a story.
- **A board** (D-062): the same comments as columns by status, behind a switch with the list; a card moves by dragging or by its menu (for the keyboard and for phones), and only to a status the person may set.
- **Themes:** light and dark for the inbox and the widget, following the computer's own choice until the person picks one (saved with the person's account since D-180, so the inbox and the widget on any app show the same choice; the browser keeps a copy so the page draws in it at once); high contrast by honouring the computer's own high-contrast mode (`forced-colors`), which is what people who need it already use, not a third theme of our own.
- **No search box in Settings** (D-062's VS Code idea, dropped): it pays off with dozens of settings; Pinpoint has about fifteen, already grouped (D-121).
- **The inbox's pages keep every M3 house rule:** fit their amount like the home (D-099), stay fresh without a reload (D-104), Pinpoint's own tooltips, everyday English, skeletons while loading, empty states, paged lists with a search over all rows, phone to large screen.

1. **The list on the server, on every store:** filters by status, kind, page, author, who claimed it, environment, file or folder, date; counts per environment and status; the pages grouped and counted (D-077); claimed since when (11.1). **Built 26 Dec 2026 (D-150): page groups kept on each comment and named by the project's page names, `author`, `claimed`, `since`, `until` and `group`, who holds it and since when, and `GET /api/projects/:key/comments/counts`; 22 tests on all six stores (SQL Server at the close-out, D-161), 27 deliberate breaks caught.**
2. **Search** as decided above, on every store, in the store suite. **Built 27 Dec 2026 (D-151): the word index `comment_word` kept as comments, thread lines and places arrive, `q` on the list, the counts and the saved list, typed filters, ranked paging; 26 tests on all six stores (SQL Server at the close-out, D-161), 29 deliberate breaks caught.**
3. **The inbox's comments page:** filters, list and the chosen comment (13.1), everything in the address, keyboard-first, paged, fresh. **Built 27 Dec 2026 (D-152): `/inbox/projects/:key/comments`, three columns that become two and then one; 19 page tests and 3 schema tests, 22 deliberate breaks caught; checked by eye at the four sizes.**
4. **One comment in full:** pictures, the "what happened before" line, thread, brief, places in the code, the deploy that made it live (12.3), and the actions the person may do. **Built 27 Dec 2026 (D-153): the chosen comment's tabs (Thread, Before it, Code, Brief) in the address, the actions with their keys and boxes, and accept and reopen on the server (12.2); 6 server tests on three stores and 22 inbox tests, 29 deliberate breaks caught; checked by eye at the four sizes.**
5. **The board.** **Built 27 Dec 2026 (D-154): four columns by where each comment stands, behind a switch with the list, in the address; moves by dragging or by a card's menu, only where an action the person may do leads; 16 tests, 20 of 22 deliberate breaks caught (one guard taken out as redundant, one checked in a real browser); checked by eye at the four sizes.**
6. **Passing a comment on** (D-108): the `pass_on` permission, the note, the thread, the count, an optional most-passes limit. **Built 27 Dec 2026 (D-155): the permission on Admin, Developer and Reviewer (existing projects through the migration or MongoDB data version 2), never an agent; a pass keeps the status and claim; refused when closed, at the limit, to oneself or off the project; 12 server and 7 inbox tests, 23 of 23 deliberate breaks caught; checked by eye in team mode at the four sizes.**
7. **Extras on a comment** (D-108): links and small images, 5 by default, 0 to 20 set by an Admin. **Built 27 Dec 2026 (D-156): links (http and https, kept as written, opened in a new tab) and images shrunk to WebP in the browser and sent to a short-lived address; whoever may reply adds them, agents too; the limit is checked before an upload and when each is kept; images count toward the space; 12 server and 9 inbox tests, 36 deliberate breaks caught; checked by eye in team mode at the four sizes.**
8. **Pins on the page** (6.6, D-112): finding each element again (8.1, 8.2) with one walk of the page (A9), colours by status, the panel with thread and actions, the filters (all, mine, waiting, fixed and waiting for a check), "Could not place", and Open in Pinpoint. **Built 27 Dec 2026 (D-157): the pins route on every store, the shared action rules, finding each part by id, chain, path or text with a score, pins coloured and kept on the screen, the panel with filters, done ones on request, the thread, actions and reply; 8 server tests on three stores and 48 widget and 5 rule tests, 71 deliberate breaks caught; checked by eye at the four sizes.**
9. **Open in app** (13.3): `pp_open`, the steps replayed (8.4, reads only), the element scrolled to, flashed and its thread opened. **Built 27 Dec 2026 (D-158): the button in the inbox to the comment's own address among the app's; the steps since the page loaded repeated, never one that changed data, the rest listed; the part flashed and the comment opened in the pins panel; 18 widget and 4 inbox tests, 28 deliberate breaks caught; checked by eye at the four sizes.**
10. **Themes** as decided above. **Built 27 Dec 2026 (D-159): every colour written once for light and dark, the choice in the inbox's account menu and the widget's Help, kept in the browser and set before the page draws; marks on the app's page keep one look; high contrast outlines focus and chosen things; 21 tests and a guard against colours outside the list, 36 of 37 deliberate breaks caught; checked by eye in dark, light and high contrast at the four sizes.**
    **Your colours (D-180, 28 Dec 2026):** each person may also pick their own main colour (buttons, links, what is chosen) in the inbox's account menu, **Your colours…**: eight offered colours, a colour picker, or the colour written as #rrggbb, with a light and a dark preview, and **Reset to default** back to Pinpoint blue. The choice and light/dark are saved with the person (`PUT /api/me/appearance` from the inbox; `PUT /api/projects/:key/appearance` from the widget, which a key may not use) and come back with the sign-in state and the project access, so the widget follows the inbox. Whatever is picked is made readable before it is used (`@pinpointjs/shared/appearance`, `readableAccent`): for each theme the colour's lightness moves one step at a time, darker in light and lighter in dark, until it reaches the WCAG AA ratio of 4.5:1 against every surface of that theme and against the words on it (white in light, near-black in dark); the preview shows the ratio and, when the colour was moved, the colour used. The server sends the finished variables, so the inbox and the widget use the same numbers. The colours that say where a comment stands (waiting, being worked on, fixed, done) do not follow the pick, so they mean the same for everyone. **Colour the page too (D-183):** a switch in the same dialog, off by default and saved with the person, tints every background, border and word of the inbox, and the widget's panels, with the colour's hue. Each tinted colour is Pinpoint's own mixed with a little of the picked colour, then moved in lightness until it is no closer to what sits on or under it than Pinpoint's own: in light a background is never darker and a word or border never lighter, and in dark the other way round. WCAG contrast depends on brightness alone, so every pair, and every status colour on every background, is at least as readable as in Pinpoint's own colours, whatever is picked; in light, white cards stay white. The widget leaves its sunken grey, a shade lighter than the inbox's, as it is.
11. **Close-out:** whole-flow tests, every level of tests, docs, learning cards, then the hands-on tables of steps 1 to 10 for the user. **Built 27 Dec 2026 (D-160, D-161): the whole-flow tests run on ports of their own, and the M4 flow test found Open in app leaving `pp_open` in a Next.js address (fixed); the server suite on all six stores, where SQL Server found migration 0003 breaking at the 2014 level (fixed); 1,129 tests, 20 whole-flow tests, lint and types clean; docs layers 3, 4, 5 and 7 updated; cards L-008 and L-068 to L-072; the hands-on tables in docs/hands-on-m4.md.**


**M5 steps** (D-185). Pinpoint on a private copy of the real app (16.1 stage 2), to tune picking, anchors and briefs on a real app. Decided by the user on 28 Dec 2026: the copy is a fresh clone of the real app's `develop` in a folder of its own beside the repos, with no remote, so it can never be pushed, on a branch `pinpoint`; it runs on port 3010 against the user's own local the real app backend, and talks to a Pinpoint server of its own in local mode (port 3485), whose database and pictures stay in the copy's folder, never in this repo (rule 10). Steps 1 to 3 are done in one go; steps 4 to 7 go back and forth with the user, since they depend on what is found on real screens. What is found goes in `docs/m5-tuning.md`, in words only: no client data, no pictures.

1. **The private copy.** Cloned, its remote removed, the real app's own packages installed. Pinpoint goes in from installable copies made by `npm run pack:host` (D-185), never by linking folders. **Done 28 Dec 2026.**
2. **The host-app changes** (16.2, 1 to 4), made in the copy only: the two packages, `withPinpoint` around next.config, the loader started in `instrumentation-client.ts`, and `setContext` with the company, the licence and the figures' view. Each change is timed and anything that trips a person up goes in the tuning list. **Found:** the real app's next.config is a function of the build's phase, which `withPinpoint` could not wrap (fixed, D-185).
3. **The CI steps by hand** (16.2, 5): a Pinpoint build of the copy, its manifest uploaded and a deploy reported with the command line, as CI would.
4. **The first look on real screens:** the user comments on the real app's real screens (charts, tables, dialogs, pop-ups, tooltips, phone sizes), and everything awkward goes in the tuning list.
5. **Tune picking** from the list. **Found:** a tooltip went as soon as the pointer moved onto it (T-16); freezing the page holds it, and anything else that goes by itself (6.3, D-186).
6. **Tune anchors:** the real app code changed in the copy, then rebuilt; each pin should find its part again or say plainly it could not (8.5).
7. **Tune briefs:** comments handed to an agent in the copy; does the brief lead to the right file and line, and what would have helped.
8. **Close-out:** a hands-on table for the user, then the full test round. **Done 29 Dec 2026 (D-190):** no separate hands-on table, as steps 4 to 7 were hands-on throughout and docs/m5-tuning.md records each fix as passed on the copy; the full round on all six stores found the packing script's setting missing from the server's list of known names (fixed); cards L-073 to L-075.

Each milestone ends with: all tests passing, design.md matching what was built, the learning log updated, and the user told which new cards to read in the docs page (see CLAUDE.md, D-075).

---

## 22. Risks

| # | Risk | What we do |
|---|---|---|
| R1 | Turbopack will not run the Babel loader well | Closed by the stamping spike: it works on the real app (D-011). A Next upgrade could still change loader rules; the plugin's tests run a real Next build of the sample app |
| R2 | React changes its hidden fiber property | Works on React 19.2 in production (D-027). If it changes: fall back to drawn-at only (`fiberFound` false); React guard test (20) |
| R3 | Ids make the bundle noticeably larger | Measured in the stamping spike: +10% compressed (D-011). Stamp only when `PINPOINT_BUILD` is set, never on client builds (17.9) |
| R4 | Pictures miss some content (cross-site images, special fonts) | Reduced by the picture spike (D-030): every way of drawing works, with repairs; what browsers forbid copying (another site's images and frames, a plain drop-down's open list) is shown as a labelled box. Other browsers, phone sizes and pages that change mid-picture were checked in M1: Chromium, Firefox and WebKit pass at desktop, tablet and phone sizes (D-031, D-066). The whole-screen picture is a help, not the only record |
| R5 | Anchors fail on pages that change a lot | Several clues plus scoring (8); "uncertain" and "could not place" are shown honestly |
| R6 | Squash merges hide fix commits | The developer links the landed commit; documented |
| R7 | Reviewers find it fiddly | The user tests it on real screens of the real app in M5, and invited testers try it in M6, before anyone else |
| R8 | The team does not want the real app change | Nothing depends on it: stages 1 to 3 need nothing from the team; bookmarklet mode (16.3) as a fallback |

---

## 23. Not in version 1

- A browser extension.
- Screen or video recording.
- Frameworks other than React (Vue, Svelte).
- Email, Slack or WhatsApp notifications. They need outside services, to be agreed separately.
- Recording request and response bodies, and matching a number on screen to the field in a response that produced it. This is a strong v2 feature.
- Agents fixing comments without a person starting them.
- Mobile apps.

---

## 24. Open questions

| # | Question | Status |
|---|---|---|
| Q1 | Where does the server run, and who pays? | Answered: the user's own server and site, paid by the user (D-007) |
| Q2 | Final product name | Open, for the user |
| Q3 | Will the team accept the real app changes (16.2)? | Not needed until stage 4 (D-008) |
| Q4 | How long are pictures kept? | Answered for the beta: kept as long as their comment (D-009) |
| Q5 | Can clients be reviewers? | Answered: no, the tool is a beta (D-010) |
| Q6 | Can others use their own database or server? | Answered: yes, through the API contract and the store interface (D-023); from M3 the database is chosen with one setting, from the databases tested on real instances (D-076) |
| Q7 | Can comments go straight to a developer's PC, without a hosted server? | Answered: no. They go to the hosted server, in Pinpoint's own database, and are pulled into a local folder (D-036) |
| Q8 | Starting values for the limits (9.5) | Answered: 100 comments a day per person, 5,000 characters, 1 GB a project, whole-screen pictures kept (D-119) |

---

## 25. Engineering principles

How Pinpoint is built, beside the fixed rules of section 17. Each principle names where it is applied. A new principle gets a design-changes.md entry first (D-020).

| # | Principle | In practice | Applied in |
|---|---|---|---|
| P1 | **Certain by construction, not by luck.** If something must never happen, design it so it cannot, rather than making it unlikely. | Ids are a counter inside a file plus a file code checked against every other file before the build (no clash possible). Each piece has exactly one writer (no mixing possible). | 4.3, 4.6; D-015, D-016 |
| P2 | **Name stored things by the fingerprint of their content.** | Pieces and cache entries are stored under the SHA-256 of what made them. An unchanged file gives the same fingerprint, so its work and upload are skipped; a changed file gives a new one, so an old result is never reused by mistake; old builds keep pointing at their own pieces. File dates and "what changed since last time" are not used: dates are reset by branch switches, fresh clones and CI's clean folders, and CI has no "last time". A fingerprint needs no history and gives the same answer anywhere. | 4.6, 4.8; D-017, D-018 |
| P3 | **Fail loudly, never silently.** A wrong result that looks right is worse than a stop. | A wrong source folder stops the build with its name. An id in the built app that the manifest does not know, or a build that stamped nothing, stops the join. | 4.6, 4.7; D-013, D-016, D-042 |
| P4 | **A test counts only if it can fail.** | Break the code on purpose, run the test, and check *why* it failed, not only that it failed. A test that also passes on broken code is fixed before the feature is called done. | 20; D-015; L-011 |
| P5 | **Measure first; speed up only what is measured slow.** | Every action is sized in 4.8. Techniques marked "Later" are taken up only when a measurement shows the need, and measured before and after. | 4.8; D-011, D-019 |
| P6 | **Record every technique, used or planned.** | Each goes into design-changes.md and the table in 4.8, even when it is for a later milestone. | 4.8; D-019 |
| P7 | **Fix and test known problems before moving on.** No workaround is left in place of a fix. | The torn manifest piece found in the stamping spike was fixed and tested the same day, not left for M1. | D-014, D-015 |
| P8 | **The host app never pays for Pinpoint unless it is switched on.** | Nothing is stamped unless `PINPOINT_BUILD` is set; the loader does two checks and stops for normal users. | 5, 17 |
