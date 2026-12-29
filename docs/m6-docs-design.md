# M6: the docs site's design (a proposal)

Written 29 Dec 2026, after the builder was chosen: Astro's Starlight (D-192 and the comparison in [m6-docs-plan.md](m6-docs-plan.md)). Starlight's own look is what most docs sites look like. This proposal keeps what Starlight does well (search, the menus, phones, accessibility) and gives the site a look and motion of its own. Built 29 Dec 2026 (D-193) in `site/`; what was built, with every number, is in `site/STYLES.md`. Not part of the docs page.

## What the research says

1. **Docs that stand out have one visual idea, carried everywhere.** Svelte's docs read like a printed manual: a serif for headings, a serif body, one burnt orange for links and the current page, and nothing else ([Svelte's design, described](https://getdesign.md/svelte/design-md)). Bun's are hairline borders and near-black code ([Bun](https://www.webdesignhot.com/design.md/bun/)). Plainer sites are remembered for nothing.
2. **Motion must have a reason.** It shows that something changed, where something went, or adds a fact; otherwise none. Most UI motion is under 300 ms and eases out (starts fast, slows at the end); things already on screen that move ease in and out ([Emil Kowalski, great animations](https://emilkowal.ski/ui/great-animations), [good vs great](https://emilkowal.ski/ui/good-vs-great-animations)).
3. **Nothing started by a key shortcut animates.** It is repeated many times a day and motion makes it feel slow; Raycast has none and feels right (same source). So Ctrl+K opens search at once, while a click on the search icon may grow it.
4. **Only `transform`, `opacity`, `filter` and `clip-path` move**, so motion stays smooth while the page is busy (same source).
5. **Every effect has a reduced-motion form.** People who ask their computer for less motion get a plain fade or none (same source, and every effect on [transitions.dev](https://transitions.dev/library.html)).
6. **Measured values for the small effects** (transitions.dev, read 29 Dec 2026):
   - text swap: 150 ms, 4 px up or down, 2 px blur, ease-in-out;
   - icon swap: 250 ms, the leaving icon shrinks to 0.25 and blurs 2 px;
   - rolling digits: 130 ms a step, 90 ms between columns, `cubic-bezier(0.35, -0.02, 0.43, 1)`, `tabular-nums`;
   - a set of steps: stagger 40 ms, quick 150, fast 250, medium 350; a smooth ease-out `cubic-bezier(0.22, 1, 0.36, 1)`, a small overshoot `cubic-bezier(0.34, 1.36, 0.64, 1)`; press scale 0.97.
7. **Curved paths and page changes** are done with the browser's view transitions: an element keeps its name across two states and the browser moves it. A curve is added by an extra `translate` keyframe at 50% ([nerdy.dev, swoop](https://nerdy.dev/swoop-there-it-is)). Starlight can take them through a `@view-transition` rule; Firefox shows the plain page change for now.
8. **Starlight can be reshaped part by part.** Any of its parts (header, search, menu, "On this page", page title, footer) can be replaced by our own, keeping the rest ([overriding components](https://starlight.astro.build/guides/overriding-components)). Its CSS is in layers, so ours sits above it.

## The idea: the docs are a page someone is reviewing

Pinpoint pins a comment to an exact place on a page. The docs use the same picture: **the pin marks where you are.**

- **In "On this page"**, a small pin sits beside the heading being read. When you scroll to the next part, the pin lifts, travels on a short arc to the next heading, and lands with a squash. It is the only moving thing while reading, and it says one fact: you are here.
- **On the home page**, the loop Pinpoint runs is shown as it happens: a comment is pinned to a part of a small sample page, the brief appears, the agent's fix lands, the pin turns from open to fixed. Readers see what Pinpoint does before reading a word.
- **The quickstart is a checklist.** Each step has a ring; a reader ticks the ones done (kept in the browser). The ring closes into a tick, and the count of steps done rolls up at the top.

## Colours

Pinpoint's inbox colours, so the docs and the tool are one thing (from `packages/inbox/src/ui/styles/tokens.css`):

| Role | Light | Dark |
|---|---|---|
| Page | `#f6f7f9` | `#0e1117` |
| Panel (menus, code) | `#ffffff` | `#161b25` |
| Ink | `#1d2433` | `#e6e9f0` |
| Pinpoint blue: links, the current page, focus | `#2f5bd3` | `#7c9cff` |
| Pin red: the pin alone, and warnings | `#e8251a` | `#ff5547` |
| Fixed green: a fixed pin and a ticked step | `#166534` | `#6fdc98` |

Blue does the work; red appears only as the pin, so the eye finds it. Dark mode uses the inbox's dark greys, not Starlight's.

## Type

| Use | Font | Why |
|---|---|---|
| Page titles and section headings | **Instrument Serif** (or Newsreader), large | A serif title is what most docs sites do not have; it reads as a handbook, calm and exact |
| Reading text, menus | **Inter**, 16.5 px, line height 1.65 | The inbox's font; built for screens |
| Code, file names, commands | **JetBrains Mono** | The inbox's code font; clear 0 and O, 1 and l |

Sizes follow one scale (12, 14, 16.5, 24, 40, 56 px). Numbers in tables and counts use `tabular-nums` so columns line up.

## Structure

- **Home:** the live loop above, then four doors (Get started, Guides, Reference, How it works), each a card with one line on who it is for.
- **Header:** the name with a small pin, the search, light and dark, the repository link.
- **Left:** the menu in the four groups. **Right:** "On this page" with the pin. **Foot:** Previous and Next, named.
- **Each page's top:** what kind of page it is (Get started, Guide, Reference, How it works) as a small label, its title, and "Copy as Markdown" for a coding agent.
- **Notes, tips, warnings** are cards with a coloured edge and a word ("Note", "Warning"), never an emoji.

## Each effect, where it goes, and why

| Effect | Where | What it tells the reader | How, and its numbers | With less motion |
|---|---|---|---|---|
| **Arc path** | The pin in "On this page", moving to the next heading | Where you are has changed | A view transition on the pin, with a `translate` lift at 50%; 350 ms, ease-in-out | The pin moves at once |
| **Squash and stretch** | The pin landing; the pin dropping onto the sample page on the home page | It landed, it is fixed in place | Stretch to 0.9 × 1.1 in flight, squash to 1.12 × 0.88 on landing, settle; 250 ms, overshoot curve | No squash |
| **Icon to search box** | The header's search icon, on a click | The search is here, ready | The icon's circle grows into the box (view transition, 250 ms, smooth ease-out). Ctrl+K and / open it at once | Opens at once |
| **Icon swap** | Copy → tick on code blocks; sun ↔ moon on the theme switch | It worked; the theme changed | 250 ms, leaving icon to 0.25 and 2 px blur | Swaps at once |
| **Text morph** | "Copy" → "Copied"; "Copy as Markdown" → "Copied"; the theme's name | The same thing, in a new state | 150 ms, 4 px, 2 px blur | Swaps at once |
| **Ring to checkbox** | Each quickstart step | This step is done | The ring's stroke closes, then the tick draws (`stroke-dashoffset`), 250 ms; the step's text dims | Tick shows at once |
| **Odometer** | "3 of 12 steps done" at the top of the quickstart; the home page's counts | Progress, as a number that changes | Rolling digits, 130 ms a step, 90 ms between columns, `tabular-nums` | Number changes at once |
| **Stagger** | The four doors on the home page; search results as they come | A set, arriving together | 40 ms between items, each rising 8 px with an opacity fade, 250 ms ease-out; once per visit | All shown at once |
| **Genie** | A copied page ("Copy as Markdown") pouring into the clipboard icon | It went there | The block's picture narrows into the icon along a curve (clip-path and scale on a view transition), 400 ms; used only for this, the rarest action | A tick on the icon |
| **Press** | Every button | It was pressed | Scale 0.97 on press, 80 ms | None |

Kept out on purpose: motion on page text while reading, on the menu when using the keyboard, anything looping or playing on its own except the home page's loop (which stops after one round and can be replayed).

## How it is built

- Starlight, with our CSS layer for colours, type and spacing.
- Replaced parts: the header (name with pin, the search that grows), "On this page" (with the pin), the page title (the label, "Copy as Markdown"), and the home page.
- New pieces: the step checklist, the rolling number, the live loop on the home page.
- All motion in CSS and the browser's own animation API; no animation library, so the pages stay light.
- Each effect is written down with its numbers as it is built, in one file (`docs-site/STYLES.md`), so the styles can be taken whole to another site later.

## To decide

| # | Decision | My suggestion |
|---|---|---|
| 1 | The idea: the pin marks where you are | Yes: it is Pinpoint's own, so the site looks like no other |
| 2 | Heading font: Instrument Serif or Newsreader | Instrument Serif: tighter and more modern at large sizes; Newsreader is warmer for long text |
| 3 | The effects in the table | All ten, each only where the table puts it |
| 4 | The home page's live loop | Yes, with a still picture until it is built |
