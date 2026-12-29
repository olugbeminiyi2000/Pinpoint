# Layer 2: the manifest

## What it does

The manifest is the private list that turns a short id from the page back into a place in the source. The browser sees `data-pp="rs3xm2sw0"`; the manifest says that is `src/products/components/help-popover.tsx`, line 9, column 6, a `<button>` inside `HelpPopover`.

## Why it exists

A built app must not carry its source paths: anyone could read them in the page (rule 3). So the build plugin (layer 1) writes only short ids into the page and keeps the map from id to place here, out of the browser. Without the manifest, a comment on a built app could say which element but never which line of code.

## Where it sits

```
  [1] build plugin ---- writes ----> [2] manifest ---- read by ----> [5] server (M3), [7] agents (M2)
```

- **In:** every source file the build stamped, with the positions of its stamped tags.
- **Out:** files on disk in the app's folder, under `.pinpoint/build/`. Never sent to browsers.

## How it works

**Step 1: one code per file.** Every source file gets an 8-character code, made from its path (`src/app/layout.tsx` is `578aaqtw`). Two paths can rarely make the same code; the file-code table settles each such group the same way on every run, so no two files in a build share one (design.md 4.3). The table is kept in `.pinpoint/build/file-codes.json`.

**Step 2: an id is the file's code and a position.** Each stamped tag in a file is numbered from 0, in the order it appears. Its id is the file's code followed by that number: `578aaqtw0` is the first stamped tag of `layout.tsx`, `578aaqtw1` the second. So an id splits in two without any lookup: the first 8 characters say which file, the rest which tag.

**Step 3: one piece per file.** For each file, a **piece** lists its stamped tags in that order: line, column, tag name, whether it draws an element (`drawn`, stamped `data-pp`) or uses a component (`usage`, stamped `data-pp-at`), and the component it sits in. It also lists the file's server components that return no tag (`noRoot`), whose uses cannot be passed on to the page (layer 4, server components).

**Step 4: each piece stored once.** A piece is stored under its **fingerprint**, the SHA-256 of its text, in `.pinpoint/build/store/`. The same file text always gives the same piece, so a file that did not change between builds is stored once and shared by every build that has it ([L-012](../learning-log.md#l-012-fingerprints-unique-ids-and-caches-that-cannot-go-out-of-date)).

**Step 5: the build's manifest points at pieces.** `.pinpoint/build/manifest.json` is short: the project, the commit and whether the working copy had changes, when it was made, the shared folders, and for each file code its path and its piece's fingerprint.

**Step 6: made after the build, then checked.** The build tool keeps its own saved results and may skip the plugin on a later build, so the manifest is made after the build from the stamping cache ([L-015](../learning-log.md#l-015-someone-elses-cache-why-the-manifest-is-made-after-the-build)). Each piece and the manifest are checked against the shared shape. Then every id in the built app must lead to a tag in the manifest, or the build stops: a quietly wrong manifest would send agents to the wrong code (D-042).

## A worked example

From the sample app. The page has:

```html
<button data-pp="rs3xm2sw0" ...>
```

`rs3xm2sw` is the file code, `0` the first stamped tag. The manifest's `files` has:

```json
"rs3xm2sw": { "file": "src/products/components/help-popover.tsx", "piece": "<64-character fingerprint>" }
```

and that piece starts:

```json
{
  "file": "src/products/components/help-popover.tsx",
  "code": "rs3xm2sw",
  "elements": [
    { "line": 9, "col": 6, "tag": "button", "kind": "drawn", "component": "HelpPopover" },
    { "line": 10, "col": 8, "tag": "CircleHelp", "kind": "usage", "component": "HelpPopover" }
  ],
  "noRoot": []
}
```

Element 0 is the `<button>` at line 9, column 6 (lines count from 1, columns from 0, as editors and Babel count them).

## What exists today, and what is planned

| Part | Status |
|---|---|
| File codes, ids, pieces, fingerprints, the build's manifest, the check of every id | **Built and tested** (M1; design.md 4.3, 4.6; D-016, D-042, D-043) |
| Local mode, which does not need the manifest: in development the ids are readable (`src/…/file.tsx:9:6`), so the server reads the place from the id itself | **Built and tested** (M1; design.md 15; D-070) |
| The server reading a build's manifest, uploaded by CI (`npx pinpoint upload-build`), to turn a built app's ids into places | **Built and tested** (M3 step 7, D-115): only the pieces the server lacks are sent; a comment gets its places when it arrives, or when its build is complete if it came first. Tried on the sample app's real review build; the whole flow in a real browser in `e2e/tests/review-and-deploy.spec.ts` (D-148) |
| Agents reading pieces for the use sites of a component that returns no tag | Planned (M2) |

## How it connects

- **Before it:** the build plugin (layer 1) stamps the ids and runs the join that writes the manifest ([01-build-plugin.md](01-build-plugin.md), step 7).
- **After it:** the server (layer 5) will turn a comment's ids into places with it, once, when the comment arrives, so a brief never needs the manifest again (design.md 4.5, 10). Coding agents (layer 7) read places from the brief, not the manifest.

## How to change or replace it

- The shapes are zod schemas in [packages/shared/src/manifest/manifest-schemas.ts](../packages/shared/src/manifest/manifest-schemas.ts). The build plugin checks against them before writing, and the server and agents read through them, so a change is made there once.
- A replacement writer (for another build tool, say) must keep: the 8-character file code from the table's rule, ids as code plus base32 position from 0, positions in the order the stamping met the tags, and pieces named by the SHA-256 of their text. Then the server, the widget and agents work unchanged.

## Ideas behind it

- [L-012](../learning-log.md#l-012-fingerprints-unique-ids-and-caches-that-cannot-go-out-of-date) Fingerprints: unique ids, and caches that cannot go out of date
- [L-015](../learning-log.md#l-015-someone-elses-cache-why-the-manifest-is-made-after-the-build) Someone else's cache: why the manifest is made after the build
