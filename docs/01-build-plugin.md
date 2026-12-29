# Layer 1: the build plugin

Last updated: 26 Dec 2026, M3 step 17 (review builds, D-115, D-148); before that M1 steps 2 to 5. Design: [design.md](../design.md) sections 4.2 to 4.8; decisions D-041 to D-043, D-045.

## 1. What it does

While your app is being built, the build plugin goes through your own source files and writes a short id onto every element and every component use, such as `data-pp="h2k8w1q04"`. At the same time it writes down, privately, where each id came from: which file, which line, which component.

## 2. Why it exists

A reviewer clicks a box on a web page. The browser knows the box (a `<div>`, a `<span>`) but not which of your files drew it. When the app is built for production it gets worse: code is shortened, names become single letters, and file information is thrown away ([L-002](../learning-log.md#l-002-what-a-build-does-to-code-minifying)).

So the link from "this box on screen" to "this file and line" must be written down **during the build**, before it is lost. Without this layer, every comment would leave the developer, or the coding agent, guessing where to look.

## 3. Where it sits

```
 IN:   your source files (.tsx) in the folders you choose, for example src/
          |
          v
   [ build plugin ]   runs inside your normal build (next build)
          |
 OUT:  1. the built app, with ids on its elements        -> what the browser loads
       2. one manifest piece per source file              -> joined into the manifest (layer 2)
```

The ids go to the browser. The pieces never do: they stay on your build machine and then on Pinpoint's server.

## 4. How it works, step by step

**Step 1: switched off unless asked.** Nothing happens unless the environment variable `PINPOINT_BUILD` is set. A normal build is exactly as before.

**Step 2: choosing the files.** You list your source folders (default `src`). The plugin turns that list into a rule for the build tool: "files ending in `.tsx`, inside these folders, never inside `node_modules`". The list is checked first. An empty list, a folder that does not exist, an absolute path, `..`, or a folder inside `node_modules` stops the build with a message naming the problem. A wrong folder would otherwise stamp nothing and say nothing.
*Code:* [packages/build-plugin/src/next/source-condition.ts](../packages/build-plugin/src/next/source-condition.ts)

**Step 3: the build hands each chosen file to the loader.** Next 16 builds with Turbopack, which can pass a file to a **loader** (a function that receives the file's text and returns new text) before compiling it ([L-003](../learning-log.md#l-003-babel-and-jsx-transforms)). Ours runs Babel with the Pinpoint plugin.

**Step 4: Babel reads the file as a tree and stamps each tag.** There is no list of tags to keep up to date. The plugin asks the same question the JSX compiler asks when it turns a tag into JavaScript: does this tag become **text** (the browser draws an element by that name) or a **reference** (a component in your code)? So any tag, including ones that do not exist yet, gets the answer the compiler gives it. For every opening JSX tag:
- a tag that becomes text is a real element in the browser, so it gets `data-pp="<id>"`. That is a plain name starting with a lowercase a-z (`<div>`, `<button>`, `<my-widget>`), a name that cannot be a variable (`<My-Widget>`, because of the hyphen) and a namespaced name (`<svg:rect>`);
- a tag that becomes a reference is a component, so it gets `data-pp-at="<id>"`. That is any other plain name (`<OrderTotalCard>`, `<_Card>`) and every dotted name (`<motion.div>` is a component, even though it starts with a lowercase letter). This records where the component was **used**, which is usually what the reviewer means. The attribute is written **last** on the tag, after any `{...props}`, so a wrapper that passes its own props on cannot overwrite it (D-026);
- fragments (`<>`, `<Fragment>`, `<React.Fragment>`) are skipped, because they allow no attributes. A fragment is known by where its name is imported from, not by its spelling: `import { Fragment as F } from "react"` makes `<F>` a fragment, and a component of your own called `Fragment` is stamped like any other.

The plugin also writes down the **component** each tag sits in: the nearest function or class around it whose name starts with a capital A-Z. That is React's own test of a component name, so a helper such as `renderRow` or a `.map(item => ...)` callback is passed over and the component it belongs to is found. A nameless function takes the name it is stored under (`const Card = memo(() => ...)` is `Card`).

A test proves these rules have no blind spots: it compiles 600 random tag names, of every shape JSX allows, with the real JSX compiler and checks that the plugin gives the same answer for each. The first-letter shortcut used in the stamping spike fails that test ([packages/build-plugin/src/stamp/](../packages/build-plugin/src/stamp/classify.ts), D-024).

**Step 4b: server components pass their use on.** A component that runs only on the server leaves nothing of itself in the browser ([L-013](../learning-log.md#l-013-server-components-and-client-components)). So in every file without `"use client"`, the plugin also makes each component hand the use ids it received to the tags it returns, as `data-pp-sc`:
- `return <main>...</main>`: the ids go onto `<main>` as an attribute, so they reach the page;
- `return <ClientBox>...</ClientBox>`: they go to the client component as a prop, which the browser does keep;
- `return <OtherServerPart>...</OtherServerPart>`: they are joined onto that component's own use, and it passes them on again.

It looks through conditions (`open ? <A /> : <B />`) and fragments (each element in `<>...</>`). A component that returns only `children` has no tag to carry the ids; the build lists such components. Nothing is wrapped, so parents that clone or inspect their children work as before (D-029).

**Step 5: making the id.** An id has two parts, so no two ids can ever be the same, however many there are ([L-012](../learning-log.md#l-012-fingerprints-unique-ids-and-caches-that-cannot-go-out-of-date)):
- a **file code**: 8 characters worked out from the file's path, checked against every other file before the build starts;
- an **element number**: the tag's position in the file, 0, 1, 2 ...

**Step 6: remembering work.** Stamping a file is the slow part. The result is saved under a fingerprint of everything that produced it, so an unchanged file, or the second pass of the same file, costs one lookup. Each saved result is written whole, never half ([L-011](../learning-log.md#l-011-writing-a-file-safely-and-proving-a-test-can-fail)).
*Code:* [packages/build-plugin/src/cache/stamp-with-cache.ts](../packages/build-plugin/src/cache/stamp-with-cache.ts)

**Step 7: the join, after the build.** The build tool keeps its own saved results and may not run the plugin at all on a later build ([L-015](../learning-log.md#l-015-someone-elses-cache-why-the-manifest-is-made-after-the-build)). So the manifest is made afterwards: for each source file, a **piece** (its path and, for each stamped tag, its line, column, tag name and the component it sits in) is taken from the saved results. Each piece, and the joined manifest, is checked against the shared shape before it is written (D-043). Then every id in the finished build is checked: each must lead to a tag in the manifest, or the build stops. A quietly wrong manifest would send agents to the wrong code (D-042).
*Code:* [packages/build-plugin/src/manifest/join.ts](../packages/build-plugin/src/manifest/join.ts)

## 5. A worked example

A made-up shop app has this file, `src/orders/order-total-card.tsx`:

```tsx
export function OrderTotalCard({ total }: { total: string }) {
  return (
    <Card title="Order total">
      <span className="figure">{total}</span>
    </Card>
  );
}
```

**After the plugin** (production build; the file code `m4c7q2xa` is made up):

```tsx
export function OrderTotalCard({ total }: { total: string }) {
  return (
    <Card data-pp-at="m4c7q2xa0" title="Order total">
      <span data-pp="m4c7q2xa1" className="figure">{total}</span>
    </Card>
  );
}
```

**The piece written for this file:**

```json
{
  "file": "src/orders/order-total-card.tsx",
  "code": "m4c7q2xa",
  "elements": [
    { "line": 3, "col": 4, "tag": "Card", "kind": "usage", "component": "OrderTotalCard" },
    { "line": 4, "col": 6, "tag": "span", "kind": "drawn", "component": "OrderTotalCard" }
  ]
}
```

**What the browser gets:** `<span data-pp="m4c7q2xa1" class="figure">$42.00</span>`. It holds no file path: just a short code. Later, a reviewer clicks the figure, Pinpoint reads `m4c7q2xa1`, splits it into file code `m4c7q2xa` and element `1`, and the manifest answers: `src/orders/order-total-card.tsx`, line 4, inside `OrderTotalCard`.

**In dev mode** (`PINPOINT_BUILD=dev`) ids are readable instead, so you can see them in the browser's inspector: `data-pp="src/orders/order-total-card.tsx:4:6"`.

**Step 8: telling the page about its build.** `withPinpoint` also writes a short note into the app, `PINPOINT_BUILD_INFO`: the project, whether ids are stamped or readable, the environment (`PINPOINT_ENVIRONMENT`, default `local`), the commit, and whether the working copy had changes not in it. The loader (layer 3) hands it to every comment, so the server knows which manifest to read (D-045).

**Step 9: a review build, and its manifest sent to the server.** There are two kinds of Pinpoint build:

| Build | Command | Ids in the page | Where a comment's place in the code comes from |
|---|---|---|---|
| On your own computer | `pinpoint-build --dev next dev` | Readable: `src/orders/order-total-card.tsx:4:6` | The id itself, at once |
| A review build, for a demo website | `pinpoint-build next build` | Short codes that say nothing: `m4c7q2xa1` | The manifest, once it is sent to the server |

A review build writes its manifest to `.pinpoint/build/manifest.json` in the app's folder, and never into what browsers get. The robot (CI) then runs `npx pinpoint upload-build` with a CI key: it sends the list of pieces, the server answers which ones it does not have yet, and only those are sent, usually a few dozen per build. A comment made on the review build before the upload has no place yet; when the build arrives, the command says how many such comments now have their places (D-115). Setting up the robot is in [layer 7](07-agents.md#setting-up-the-robot-ci).
*Code:* [packages/cli/src/upload-build.ts](../packages/cli/src/upload-build.ts)

## 6. What exists today

| Part | State |
|---|---|
| Running the plugin inside a real Next 16 Turbopack build | **Proven** in the stamping spike with throwaway code ([spikes/](../spikes/README.md), D-011) |
| Choosing and checking the source folders (step 2) | **Built and tested** (13 tests; D-013) |
| Deciding element or component, fragments, and the component a tag sits in (step 4) | **Built and tested** (34 tests, checked against the JSX compiler; D-024) |
| Server components passing their use on (step 4b) | **Built and tested** (10 tests); **proven** on a server-first test app and on a real production app (D-029) |
| Two-part ids, the file-code table, the stamping cache (steps 5 and 6) | **Built and tested** in M1 (D-041) |
| `withPinpoint` and the `pinpoint-build` command | **Built and tested** in M1 (D-041), including the build information (step 8) |
| The join, the shape check and the check of the built app (step 7) | **Built and tested** in M1 (D-042, D-043) |
| A review build sent to the server, and a comment on it given its places (step 9) | **Built and tested** in M3 (D-115); the whole flow in a real browser, from the build to the comment's places: `e2e/tests/review-and-deploy.spec.ts` (D-148) |
| A real Next 16 build of the sample app | **Tested** on every full test run: built twice, every id in the pages leads to its exact tag; 361 tags in 39 files |

**What it costs**, measured in the stamping spike on a real app: the browser files grew by about 10% (compressed), and the build took up to about a minute longer. That cost applies only when `PINPOINT_BUILD` is set; normal builds are untouched. How each step grows on a very large app (100,000 files) and what keeps it fast is in [design.md 4.8](../design.md#48-how-it-scales).

## 7. How it connects

- **Before it:** your source code and your normal build command. You add one wrapper to `next.config`:
  ```ts
  import { withPinpoint } from "@pinpointjs/build-plugin/next";
  export default withPinpoint(nextConfig, { project: "shop", sourceFolders: ["src"] });
  ```
  and build with `pinpoint-build next build` (or `pinpoint-build --dev next dev` for readable ids).
- **After it:**
  - The joined pieces become the **manifest** ([layer 2](README.md#the-layers)), which is uploaded to the server and never sent to browsers.
  - The ids in the page are what the **widget** ([layer 4](README.md#the-layers)) reads when a reviewer picks an element.

## 8. How to change or replace it

- **Different folders:** set `sourceFolders`, for example `["app", "components"]`. A folder that does not exist stops the build.
- **Another build tool:** the loader is a standard webpack-style loader, so webpack builds can use it too. Other tools (Vite, for example) would need a small adapter that calls the same Babel plugin.
- **A faster rewrite** (for example in Rust, as an SWC plugin) is welcome, as long as it keeps the contract:
  1. the same attributes: `data-pp` on elements, `data-pp-at` on component uses, `data-pp-sc` passed on by server components, fragments skipped;
  2. the same ids: file code from the shared file-code table, element number in source order;
  3. the same piece format, written one writer per file.

  Then the manifest, the widget and the server keep working unchanged.

## 9. Ideas behind it

- [L-001](../learning-log.md#l-001-elements-the-dom-and-the-inspector) Elements, the DOM and the inspector
- [L-002](../learning-log.md#l-002-what-a-build-does-to-code-minifying) What a build does to code
- [L-003](../learning-log.md#l-003-babel-and-jsx-transforms) Babel and JSX transforms
- [L-011](../learning-log.md#l-011-writing-a-file-safely-and-proving-a-test-can-fail) Writing a file safely, and proving a test can fail
- [L-012](../learning-log.md#l-012-fingerprints-unique-ids-and-caches-that-cannot-go-out-of-date) Fingerprints: unique ids, and caches that cannot go out of date
- [L-015](../learning-log.md#l-015-someone-elses-cache-why-the-manifest-is-made-after-the-build) Someone else's cache: why the manifest is made after the build
- [L-016](../learning-log.md#l-016-monorepos-module-systems-and-bundling-how-a-package-reaches-next) Monorepos, module systems and bundling
- [L-017](../learning-log.md#l-017-schemas-one-shape-checked-at-every-border) Schemas: one shape, checked at every border
