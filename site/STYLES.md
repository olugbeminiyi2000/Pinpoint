# Pinpoint docs: the styles

Every colour, font and effect on Pinpoint's docs site, with its numbers and the reason for it, so the whole look can be taken to another site. The design is argued in `docs/m6-docs-design.md`; this file is what was built. The site is Astro's Starlight with four of its parts replaced and two stylesheets on top.

## The idea

The docs are a page someone is reviewing. Pinpoint pins a comment to an exact place on a page, so on its docs **the pin marks where you are**: beside the part being read, on the layer plates, on the home page's sample shop. Blue does the work; red is only ever the pin, so the eye finds it; green means fixed.

## Colours

Light is the inbox's own `tokens.css`, so the docs and the tool are one thing. Dark is true black with plain greys (no blue in them), the user's choice: blue stays only on what you act on.

| Role | Light | Dark |
|---|---|---|
| Page, header and menu | `#f6f7f9`, header and menu `#ffffff` | `#000000` |
| Panels: cards, code | `#ffffff` | `#0f0f0f` |
| Ink | `#1d2433`, headings `#111827` | `#ededed`, headings `#ffffff` |
| Quiet text | `#5b6476` | `#8f8f8f` |
| Hairlines | `#e3e6ec` | `#1f1f1f` |
| Blue: links, the current page, buttons, focus | `#2f5bd3` | `#7c9cff` |
| Blue, soft: the current page's pill, a row a link landed on | `#dbe4fb` | `#141b33` |
| Red: the pin, warnings | `#e8251a` | `#ff5547` |
| Green: fixed, a step done | `#166534` | `#6fdc98` |

Code blocks take these colours too (`styleOverrides` in `astro.config.mjs`), not their highlighting theme's own background.

## Type

| Use | Font | Size |
|---|---|---|
| Page titles, section headings, card titles, big numbers | Instrument Serif 400 (and its italic for the home line's second half) | 56 (titles), 40 (sections), 24 (cards) |
| Reading, menus, buttons | Inter Variable | 16.5, line height 1.65; menus 14 |
| Labels above titles ("GET STARTED") | Inter 600, capitals, letter spacing 0.08em | 12 |
| Code | JetBrains Mono Variable | 14 |

One scale only: 12, 14, 16.5, 24, 40, 56 px. Numbers in tables and counts use `tabular-nums`, so columns line up. All fonts are served from the site itself (Fontsource), not from Google.

## Shapes

- Buttons and the search box: fully round (`999px`).
- Cards, plates, code: `0.75rem` to `1rem` corners, a 1 px hairline, no shadow except on things that float (search window, the sample shop, the bubble).
- Each page's top: a small red dot, the part of the site in blue capitals, the title in the serif, "Copy as Markdown" on the right.

## Motion: the rules

1. Every effect says something: that a thing changed, where it went, or that it is done. Nothing moves for decoration.
2. Nothing started by a key shortcut moves: Ctrl+K and `/` open the search at once.
3. Only `transform`, `translate`, `scale`, `opacity`, `filter` and `clip-path` animate, so motion stays smooth on a busy page.
4. With less motion asked for (`prefers-reduced-motion: reduce`), every state changes at once.
5. One set of timings:

| Name | Value | Used for |
|---|---|---|
| `--pp-quick` | 150 ms | colour changes, text morph |
| `--pp-fast` | 250 ms | most effects |
| `--pp-medium` | 350 ms | the pin's move, the progress bar |
| `--pp-slow` | 400 ms | the genie |
| `--pp-stagger` | 40 ms | between items of a set |
| `--pp-ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | things arriving |
| `--pp-ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | things already on screen that move |
| `--pp-overshoot` | `cubic-bezier(0.34, 1.36, 0.64, 1)` | landings, the tick's squash |
| `--pp-reel` | `cubic-bezier(0.35, -0.02, 0.43, 1)` | rolling digits |

## Each effect

| Effect | Where | What it says | How | Numbers |
|---|---|---|---|---|
| **Arc path** | The pin in "On this page" (`TableOfContents.astro`) | Where you are reading has changed | Web Animations keyframes on `translate`: out to the left at the middle of the move, the further the move the wider the arc. Starts from wherever the pin is, even mid-move | 350 ms, ease-in-out; arc 6 px plus 1 px for every 12 px moved, at most 14 px |
| **Squash and stretch** | The same pin; the home page's pin dropping onto the button; a ticked step | It landed, it is fixed in place | `scale` keyframes from the pin's tip (`transform-origin: 50% 100%`) | In flight `0.88 1.12`, landing `1.14 0.86`, then `1 1`; the drop: `1.2 0.8` at 75% |
| **Icon to search box** | The header's search (`site.ts`) | The search is here, ready | On a click only: the window's frame is clipped to the button's shape and opens to its own, `clip-path: inset(... round)`; its contents fade in after 40% | 250 ms, ease-out |
| **Icon swap** | Copy on code blocks (its own two drawn icons put into Expressive Code's button by `copyTicks` in `site.ts`: copy, then a green tick for 1.5 s); "Copy as Markdown"; the colours button (laptop, sun, moon); the home page's pin, red to green | It worked; the state changed | Two icons in one grid cell; the leaving one shrinks and blurs out | 250 ms; leaving icon `scale(0.25)`, `blur(2px)`, opacity 0 |
| **Text morph** | "Copy as Markdown" to "Copied"; Auto, Light, Dark; "Add to ca…" to "Add to cart"; "Open" to "Fixed" | The same thing, in a new state | The word leaves upwards and the new one arrives from below (`textSwap` in `motion.ts`) | 150 ms each way, 4 px, `blur(2px)` |
| **Ring to tick** | Each numbered step of the quickstart (`site.ts`) | This step is done | A ring button before the step; on tick the ring fills green, the tick draws itself (`stroke-dashoffset` 16 to 0), the button squashes; kept in the browser | 250 ms; the tick starts 100 ms after the fill |
| **Odometer** | "3 of 14 steps done"; the home page's counts | Progress, a number that changed | An invisible copy of the number holds its place and its line, so the digits sit on the same line as the words beside them; over it, each digit a column of 0 to 9, one line high (`--odo-line: 1.2em`), moved with `translate` (`odometer` in `motion.ts`) | 300 ms plus 60 ms per digit travelled; columns start 90 ms apart from the right; `--pp-reel` |
| **Stagger** | Search results; the home page's four doors; the layer plates | A set, arriving together | Each item rises 8 px from opacity 0, the next 40 ms later; once per visit | 250 ms, ease-out, 40 ms apart |
| **Genie** | "Copy as Markdown" (`genie` in `motion.ts`) | The page went into the button | A sheet the size of the page in view, drawn as faint lines, is clipped by a six-point `clip-path: polygon`: first the edge nearest the button narrows to it, then the rest is drawn through | 400 ms, accelerating (`cubic-bezier(0.55, 0, 0.75, 0.2)`), fading to 0.2 |
| **Press** | Every button | It was pressed | `scale: 0.97` while held | 80 ms |
| **Page change** | Moving between pages | A new page | The browser's own view transition across pages: the page's part fades out and the new one rises 8 px; header and menu stay | 120 ms out, 250 ms in; Firefox changes page plainly |

## The home page's loop

The sample shop in `LoopDemo.astro`, one round of about 6 s when it comes into view, then a round play-again button (its name, "Play again", is read out but not shown):

| At | What happens | Effect |
|---|---|---|
| 0.5 s | The pin drops onto "Add to ca…", dashed red outline round it | Squash and stretch |
| 0.85 s | The comment opens from the pin: SHOP-1, Bug, Open | Scale 0.9 to 1 with 2 px blur out, 250 ms |
| 2.1 s | The brief's three lines arrive | Stagger, 40 ms apart |
| 3.8 s | The fix lands: "Add to ca…" becomes "Add to cart" | Text morph |
| 4.7 s | The pin turns green, "Open" becomes "Fixed", step 4 marked | Icon swap, text morph |

With less motion asked for, the finished state shows at once.

## Icons and labels

- **Every icon is drawn** (an inline SVG, stroke 1.75 to 2, round ends), never a character standing in for one: the home page's doors end in a drawn arrow, not "→".
- **A page's label** above its title says its part of the site, with a pill for its number where it has one: "How it works" with "Layer 3"; "Idea behind it" with "L-012". Never two things joined by "·".

## Links to codes and short forms

The docs cite decisions (D-115), milestones (M3), cards (L-012), tuning rows (T-16), the design's sections (4.3) and rules (17.8). Each is a link to where it is written out, and the first use of a short form on a page (MCP, S3) links to "Words and abbreviations". Where a link lands is an empty `.pp-at` mark, kept clear of the top bar by `scroll-margin-top`; the table row or list item holding it is lit in the soft blue while it is the page's target. How the sync finds them is in `scripts/sync-lib.mjs`.

## The files

| File | What it holds |
|---|---|
| `src/styles/pinpoint.css` | Colours, type, the menu, tables, notes, Previous and Next |
| `src/styles/motion.css` | Every effect's CSS, the timings, the less-motion rule |
| `src/scripts/motion.ts` | `textSwap`, `odometer`, `genie`, `lessMotion` |
| `src/scripts/site.ts` | The search growing, the copy tick, the quickstart checklist |
| `src/components/Pin.astro` | The pin itself |
| `src/components/TableOfContents.astro` | "On this page" and its pin |
| `src/components/PageTitle.astro` | Each page's top and "Copy as Markdown" |
| `src/components/ThemeSelect.astro` | The colours button |
| `src/components/SiteTitle.astro` | The name in the header |
| `src/components/LayerStack.astro` | The layer plates |
| `src/components/LoopDemo.astro` | The home page's loop |
| `src/pages/index.astro` | The home page |

## Sources

- Emil Kowalski, [Great animations](https://emilkowal.ski/ui/great-animations) and [Good vs great animations](https://emilkowal.ski/ui/good-vs-great-animations): reasons, durations, no motion for key shortcuts.
- [transitions.dev](https://transitions.dev/library.html): the numbers for text swap, icon swap and rolling digits.
- Adam Argyle, [Swoop, there it is](https://nerdy.dev/swoop-there-it-is): curved paths.
