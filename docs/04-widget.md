# Layer 4: the widget

**Standalone installation (D-226):** ordinary visible page elements can be chosen without stamped source ids. targets.ts reads the live DOM for pointer, keyboard, words and area selection; it excludes Pinpoint's own interface and hidden helpers, and does not change host elements. Comments have a null source id, no invented commit, and DOM/text anchors for conservative pin placement. The existing stamped selection path remains available. The [standalone quickstart](standalone.md) describes installation and limits.

Last updated: 26 Dec 2026, M3 step 17 (review builds' places, D-115); M3 step 5 (the widget signed in on a team server, D-109); before that M1 step 7 and Pinpoint's own tooltips. Design: [design.md](../design.md) sections 4.4, 5.3, 6, 6.1 and 7.4; decisions D-046 to D-070.

## 1. What it does

The widget is what a reviewer sees and uses inside your app: they pick an element, write a comment and see the pins left by others. Since M1 a reviewer can pick an element, some words or an area, write a comment and send it, with two pictures and everything the loader recorded; pins come later. Underneath are three parts proven in the spikes. **Sitting on any page without changing it**, above the app's dialogs, which stay open while a reviewer comments on them. **Finding where a picked element comes from**: when the reviewer picks something, the widget works out the exact place in your code that drew it, and every place where the components around it were used. **Taking a picture** of what the reviewer saw, inside the browser, with no permission window.

## 2. Why it exists

A comment that says "this number is wrong" is only useful to a developer or a coding agent if it says *which* code drew that number. The page itself does not know: after a build, an element is just an element. The build plugin (layer 1) wrote short ids onto the page so it can be found again. The widget reads them back.

Without the chain of use sites, an agent would know only the innermost line, such as the `<span>` inside a shared `Card` component. That `Card` is used in fifty places. The chain says which use the reviewer was looking at.

## 3. Where it sits

- **In:** the element the reviewer picked, in the running app, and React's own record of the page.
- **Out:** a comment sent to the server (layer 5): what the reviewer wrote, the element's anchor (several clues to find it again), its ids (**drawn at**, the element itself, and **used at**, every component use around it, innermost first), the page, the app's own context, the loader's recent requests, errors and steps, and two pictures. The manifest (layer 2) turns each id into a file, a line and a component name.

## 4. How it works, step by step

**Step 1: drawn at.** The build put `data-pp="<id>"` on every real element. The widget reads it from the picked element, or from its nearest parent that has one (an element drawn by a library in `node_modules` has no id of its own).

**Step 2: React's own tree.** A component use, such as `<OrderTotalCard total={42} />`, leaves no element of its own in the page, so its `data-pp-at` id cannot be read from the page. But React keeps every component it has drawn in its own tree, the **fiber tree**, with the props each was given. Every element React draws holds a hidden link into that tree, on a property whose name starts with `__reactFiber$` ([L-004](../learning-log.md#l-004-react-fibers-reacts-own-tree)).

**Step 3: walk up once.** From the picked element's fiber, the widget follows `return` (the parent) up to the top. On the way it collects every `data-pp-at` it finds in the props, and every id in `data-pp-sc`, the uses that server components passed on (see below). That list is **used at**, innermost first.

**Step 4: each use once.** A wrapper component that passes its props on to an inner component, or `memo` and `forwardRef`, shows the same id on several fibers. The widget keeps each id the first time it shows.

**Step 5: say what could not be seen.** If no fiber link is found (React changed its hidden link, or the element was not drawn by React), the widget says so, rather than reporting "no uses".

**Step 6: read again if chosen too early.** A page made on the server shows before React has taken it over, and until then its elements have no link ([L-025](../learning-log.md#l-025-hydration-why-pinpoint-must-not-change-the-page-before-react-takes-over)). If a reviewer chose a part in that moment, the widget reads the chain again when the comment is sent; React keeps the same elements when it takes over, so the link is there by then. If it is still missing, sending waits for it, a look every 100 ms for up to 5 seconds, then goes as it is (D-073; `anchorWhenReady` in [packages/widget/src/pick/anchor.ts](../packages/widget/src/pick/anchor.ts)).

Two things the walk gets right without any extra work:
- **Pop-ups and dialogs.** React often draws them at the end of the page (a **portal**), far from where they are used. The fiber tree still links them to the component that opened them, so the chain leads back to the button, not to the end of the page.
- **Wrappers.** The build plugin writes the id as the **last** attribute of a tag, so a wrapper's `{...props}` cannot overwrite it (D-026). Written first, most chains on a real dashboard lost the inner use sites of shared wrappers such as tooltips.

**Server components.** In Next, a component that runs only on the server sends finished elements to the browser and has no fiber there ([L-013](../learning-log.md#l-013-server-components-and-client-components)). On its own, where it was used could not be seen. So the build plugin makes each such component pass the use ids it received on to the tags it returns, as `data-pp-sc` (layer 1, step 4b). The widget reads them like any other use. Two things still have no use to find: the root layout and pages, which Next draws itself, and a component that returns only `children`, which has no tag of its own to carry the id. For those the brief says so and lists the component's use sites from the manifest.

**Pictures.** When the reviewer comments, the widget takes one picture of the visible page, inside the browser ([L-014](../learning-log.md#l-014-how-a-page-becomes-a-picture-inside-the-browser)). Both the whole-screen picture and the close-up of the picked element are cut from it.

1. **Read the live page first.** One walk of the page notes what a copy would get wrong: where scrolled areas are scrolled to, where sticky and pop-up elements sit, which dialogs are lifted above the page, which text sits on one line, how wide each table's columns are, and which parts are off screen.
2. **Copy.** The library copies the page's elements with their worked-out styles, skipping the contents of anything off screen and the page's style variables. As each element is copied, the notes from step 1 are written onto its copy.
3. **Draw.** The copy becomes an SVG image, which the browser draws onto a canvas. Then the whole screen is saved at most 1600 pixels wide, and the close-up with 16 pixels of space around the element, both as WebP.
4. **Say what could not be copied.** An image or frame from another site that does not allow reading becomes a labelled box, never a blank.
5. **Notice a page that changes.** While the copy is made, the widget watches for changes to what is on screen ([L-027](../learning-log.md#l-027-promise-steps-and-timers-what-can-happen-in-the-middle-of-a-copy)). After one change the picture is taken again. If the page changes again, the picture is kept and marked "possibly mixed" (D-063).
6. **Match the screen's sharpness.** The picture is drawn with as many pixels as the screen used, on a sharp phone or a page that is zoomed out ([L-026](../learning-log.md#l-026-css-pixels-screen-pixels-and-the-visual-viewport)).

`npm run check:pictures` checks all this in Chromium, Firefox and WebKit, at desktop, tablet and phone sizes, against each browser's own screenshot (D-063, D-066).

WebGL drawings are the one thing that must be prepared before the app starts: in review builds the loader asks every WebGL canvas to keep its drawing.

**Sitting on the page.** The widget must not change how the app looks or behaves, and the app must not change the widget ([L-005](../learning-log.md#l-005-shadow-dom)).

1. **A sealed box.** The widget draws inside a Shadow DOM, attached to its own element (the host), which is reset so no app rule reaches it. The widget sets its own colours and sizes, because the app's style variables pass into the box.
2. **Under `<html>`.** The host is placed next to `<body>`, not inside it, out of reach of zoom on `<body>` and of dialog libraries that switch off everything in `<body>`.
3. **On top of everything.** The host is a popover in the browser's top layer, which no `z-index` can cover. When the app opens a dialog or popover of its own, the widget is lifted above it again.
4. **The app never hears the widget.** Listeners on the window, registered by the loader before the app's own code, stop every pointer, mouse, focus and key event that starts in the widget before the app sees it, so the app's dialogs and menus do not think the reviewer clicked outside them. The shield then hands the widget a copy of the event that cannot leave its Shadow DOM, so the widget's ordinary handlers run and the app still sees nothing ([L-021](../learning-log.md#l-021-an-events-journey-and-a-copy-that-stays-inside)).
5. **Inside the browser's own dialog.** While the browser's own modal dialog or popover is open, the widget moves inside it, because the browser makes everything else unclickable. It moves back when it closes.
6. **Its own fonts.** Inter and JetBrains Mono are added to the browser's font list under names only Pinpoint uses, so no style is added to the app. If they are blocked, the system font is used.

**Picking.** Picking is on as soon as Pinpoint opens, from its button or `Alt+C`. Comment, or `Alt+C` again, turns it off and on. It has two steps: select, then comment (D-049).

1. **Outline.** A blue outline follows the mouse around the stamped element under it. Its label gives a plain name on one line ("Heading: Dashboard", "Menu item: Shop settings", "Card: Revenue $21,200", "Icon"), never a tag or class name. A part of the app's own code is named by the file it is written in, so the name is always the app's own words, in any app. The label goes above the outline, or beneath it when there is no room, and always stays on the screen. The outline does not catch the mouse, so the page still responds to hovering. It stays on its element however the page moves, even without a scroll event (an animation): the element's place is read once a frame. While picking, the page does not bounce when pulled past its top, because that movement is hidden from the page.
2. **Presses are caught.** While picking, presses on the app are stopped and cancelled at the window, so picking a button does not press it and an open dialog or menu stays open.
3. **Select.** A click selects what is outlined: the outline stays and stops following the mouse. The arrows move it, wherever the keyboard focus is: `Arrow up` to the visibly bigger element around it, `Arrow down` into it or back, `Arrow left` and `Arrow right` to the elements beside it. `Esc` lets go of a selection; with nothing selected, `Esc` stops picking.
4. **Comment.** A right-click on the selection opens a menu of the four kinds, Change, Bug, Question and Note, each with its icon and letter; choosing one opens the form with that kind chosen. `Enter` opens the form at once, as a Change. The outline stays on the selection while the form is open.
5. **The bar and the small button.** The widget arrives as soon as Pinpoint wakes, folded into one small round button in the corner (D-059). Hovering it, or reaching it with Tab, shows Pinpoint's own tooltip, "Enter comment mode" with `Alt+C`. A click on it, or `Alt+C`, starts picking; while picking, Pinpoint's bar runs across the whole bottom of the screen, and stopping folds it again. The bar's Shrink button folds it into the same round button while picking goes on; a ring then shows that comment mode is on, a click opens the bar again, and the last state is remembered in this browser (D-064, D-065). Every control with a tooltip uses Pinpoint's own card, never the browser's title box: it waits a moment on hover, shows at once on keyboard focus, and is moved in to stay whole at the screen's edge (D-067). The page gets that much extra room at its bottom, so everything on it can still be scrolled into view above the bar or the button (D-055). The room is a rule in Pinpoint's own `<style>` element, so a React page still hydrating is not disturbed (D-059).
6. **Tips and Help.** The bar says what is happening ("You chose: Heading: Dashboard"), in everyday words for any reviewer (D-068), with tips for what can be done now, each with its key or icon. `Alt+C` is the way to use the page: one press stops picking, a second starts it again. "Hide tips" hides every tip, remembered in this browser. The question-mark button opens Help: everything there is to do, and the switch that brings the tips back.
7. **Other ways.** A drag selects an area (the smallest stamped element holding it, plus the area's place inside it). A drag is never exact, so the area may run a few pixels past that element's edges: a drag around a table row picks the row, not the whole page (D-058) and opens the menu where the drag ends. Selecting words while not picking shows a "Comment on these words" chip; the words are saved with 32 characters before and after them. The mouse wheel scrolls as usual.
8. **Menus from a library.** A menu item drawn by a library carries only the place where the app's code used it (`data-pp-at`). It is picked like any other element, and named by what a reviewer sees: a wrapper the library puts around a menu is named as the menu (D-069).
9. **Read at once.** The anchor (where the element is, its text, role, place in the page and among its twins) and the pictures are taken when the reviewer chooses to comment, because the page may change while they write.

**Writing and sending.**

1. **The form** opens beside the selected element, never over it: kind (Change, Bug, Question, Note, with icons; the one chosen in the menu is already chosen), an optional title of up to 120 characters for lists (`Enter` in it moves on to the text; D-061), the text with a count against the project's limit, and "Include the whole screen" (on by default). `Esc` or Cancel closes it and keeps the selection; the app's dialog stays open.
2. **Send** closes the form at once, lets go of the selection, and picking carries on. In the background the comment goes to the server, tried again while the page is open if the network drops, always with the same retry id, so a lost answer never makes a second comment. Then each picture: an upload address from the server, then the picture to it.
3. **The notification**, a card above the bar or the small button, says "Sending…", then "Sent as SAMPLE-3" for five seconds (D-056). If the server refuses the comment, it says why, in the server's words. If a picture could not be sent, the comment is kept and the status says it went without it.
4. **End Review** waits for feedback to finish sending, revokes the widget sign-in, clears activation and reloads the current page. The inbox stays signed in.

The widget is 69 KB, 27 KB compressed, fetched only when a reviewer opens it. It checks the server's answers by hand rather than with the shared schemas, which would make it seven times larger (D-047).

## 5. A worked example

Made-up source, in `src/orders/order-total-card.tsx`:

```tsx
export function OrderTotalCard({ total }: { total: number }) {
  return (
    <Card title="Order total">
      <span className="figure">${total}.00</span>
    </Card>
  );
}
```

and in `src/orders/order-page.tsx`, line 12:

```tsx
<OrderTotalCard total={42} />
```

The reviewer picks the figure `$42.00`. The widget reads:

```json
{
  "drawnAt": "m4c7q2xa1",
  "usedAt": ["m4c7q2xa0", "r8d2k9pq3"],
  "fiberFound": true,
  "steps": 9
}
```

Through the manifest that reads as:

- drawn at `src/orders/order-total-card.tsx:4 <span>` in `OrderTotalCard`
- used at `src/orders/order-total-card.tsx:3 <Card>` in `OrderTotalCard`
- used at `src/orders/order-page.tsx:12 <OrderTotalCard>` in `OrderPage`

## 6. What exists today

| Part | State |
|---|---|
| Reading drawn at and the chain of use sites | **Built and tested** (9 tests with real React; `packages/widget/src/chain/`) |
| Reading the chain again for a part chosen before React took over | **Built and tested** (D-073): 5 tests with React's own server rendering and takeover; a whole-flow test that holds the app back, sends, then lets it through |
| Reading the owner chain in a development build (local mode) | **Built and tested** (D-070): 4 tests with real React, server components and a loop; a browser check from a real send on the sample app |
| The same, on a real app's production build | **Proven** in the component-chain spike: every stamped element found on a sign-in page, a full dashboard and a pop-up; all 385 chains of the dashboard read in 3.8 ms (D-027) |
| Uses of server components | **Built and tested**, and **proven** in the server-component spike on a server-first test app and on a real production app (D-029) |
| Candidates when no use can be found | **Designed** (design.md 4.4); built with the brief in M1 |
| Pictures | **Proven** in the picture spike on a test page with every way of drawing and on a real production app: charts, dialogs, menus, lists and tooltips within 0 to 4% of Chrome's own screenshot; 1.5 to 4.5 s a picture; whole screen 22 to 85 KB (D-030). Proven in Chrome on a desktop screen only; written again with tests in M1, which also checks Firefox, Safari, phone sizes and pages that change mid-picture (D-031) |
| Sitting on any page: sealed styles, on top, dialogs kept open, own fonts | **Proven** in the style-isolation spike on a hostile test page and on a real production app: 0 of the app's elements changed, 0.00% of its screen changed, the widget identical to a blank page, and every dialog and menu stayed open while something in it was picked and a comment typed (D-034). Written again with tests in M1 |
| Picking: select then comment, the four arrows, element, words, area; the outline, label and plain names | **Built and tested** in M1: unit tests, and a browser check on the sample app (116 checks, plus a check of "See what was saved" from a real send; run with real scrollbars as in a person's Chrome, including the notification, a menu at the right edge, the bar across the bottom and the folded button and its tap-pointer mark playing on hover and staying still when less motion is asked (D-060), the page's room under them, a whole card named by its file, the widget arriving folded at once with its own tooltip, Pinpoint's own tooltip on every control of the bar and Help and none of the browser's, kept inside the screen at its right edge, `Alt+C` remembered while the widget is on its way, the loader's own button only when the server is down, opening by `Alt+C`, the menu of kinds, hiding the tips and bringing them back, the outline following an element moved without scrolling, the outline staying while writing, the label on screen at the top, a library's profile menu staying open while an item in it is picked, the app's dialog staying open while picking, typing and sending inside it, and picking a button not pressing it) |
| Comment form, background sending with retries, the status line, End Review | **Built and tested** in M1 |
| Pictures in the widget | **Built** in M1 from the spike's capture; both arrive with each comment on the sample app. **Checked** against each browser's own screenshot in Chromium, Firefox and WebKit at desktop, tablet and phone sizes: every scored element within 5% (D-066). Safari itself needs a Mac (M6) |
| Signing in on a team server (design.md 11.2) | **Built and tested** (M3 step 5, D-109). Signed out, the widget says "Sign in to leave comments on this app." with a Sign in button, and Comment opens the sign-in window (the inbox's `/inbox/connect` page, 480 by 720). The window sends the token back to this page's address only; the widget takes it only from the Pinpoint server, for its project. It keeps `pp:KEY:signin` and sets `pp:KEY:on`, so the loader wakes on this app from then on, and sends `Authorization: Bearer` with each call except the picture upload. A comment sent while signed out waits and goes once signed in. Help shows "Signed in as ..." with Sign out. 15 unit tests and a browser test; every one of 11 deliberate breaks caught. A local server needs no sign-in |
| Pins on the page, their panel, the count and the inbox link | **Built and tested** (M4 step 8, D-157): each comment's part found again by id, chain, path or text with a score (sure at 50 and 10 ahead, dashed otherwise), pins coloured by where each stands and kept on screen, a panel with filters (all, mine, waiting, to check), done ones on request, "Could not place", the thread, the actions the person may do and a reply, and Open in Pinpoint; read again every 30 seconds and after a sign-in. 48 tests, 71 deliberate breaks caught |
| Open in app (design.md 13.3) | **Built and tested** (M4 step 9, D-158, D-160): from `pp_open`, the steps made on that page repeated up to the first that changed data, the rest listed; the part scrolled to the middle and flashed twice (steady when less motion is asked); the comment opened in the pins panel; `pp_open` taken out of the address in a way Next.js takes in, and again if a router still starting writes it back. 21 tests, and the whole flow in a real browser (`e2e/tests/m4-flow.spec.ts`) |
| Light, dark and high contrast | **Built and tested** (M4 step 10, D-159): the panels follow the computer's setting or the choice under Colours in Help, kept in this browser; marks on the app's own page keep one look; high contrast outlines focus and what is chosen. 11 tests |

## 7. How it connects

- **Before it:** the build plugin (layer 1) wrote `data-pp` and `data-pp-at` into the page; the loader (layer 3) starts the widget only for reviewers.
- **After it:** the comment goes to the server (layer 5), which numbers it and turns its ids into files and lines: at once for readable ids (`npm run dev:pinpoint`), and through the manifest (layer 2) for a review build's short ids, once CI has sent it (D-115). The page never holds a file path in a review build.

## 8. How to change or replace it

- **Another framework than React:** the reader is the only part that knows about React's fiber tree. A replacement for another framework must give the same output: `drawnAt`, `usedAt` innermost first with each use once, `fiberFound` (or its equivalent), and `steps`.
- **A damaged or unusual tree:** a walk stops after `maxSteps` fibers (100,000 by default), so it can never run forever.
- **Another picture method:** the picture step takes the visible page and gives back one image; anything that does that can replace it (for example screen sharing, where a reviewer allows it). The repairs belong to the copying method and go with it.
- **A new kind of dialog or overlay in an app:** if it closes when the widget is used, find which event or browser rule closes it. An event belongs in the shield's list; a browser rule (like the modal dialog's) needs the widget moved inside it, as for the browser's own dialog. Add it to the spike's test page first, so the check fails before the fix.
- **Another way to send:** everything the widget sends is a `NewComment` (packages/shared) to `POST /api/projects/:key/comments`, then pictures through `POST /api/uploads`. A replacement widget only has to send the same.
- **What must stay the same:** the attribute names `data-pp`, `data-pp-at` and `data-pp-sc` (ids separated by spaces, innermost first), written by layer 1, and ids that the manifest can resolve.

## 9. Ideas behind it

- [L-001: Elements, the DOM and the inspector](../learning-log.md#l-001-elements-the-dom-and-the-inspector)
- [L-004: React fibers: React's own tree](../learning-log.md#l-004-react-fibers-reacts-own-tree)
- [L-005: Shadow DOM](../learning-log.md#l-005-shadow-dom)
- [L-013: Server components and client components](../learning-log.md#l-013-server-components-and-client-components)
- [L-014: How a page becomes a picture inside the browser](../learning-log.md#l-014-how-a-page-becomes-a-picture-inside-the-browser)
- [L-017: Schemas: one shape, checked at every border](../learning-log.md#l-017-schemas-one-shape-checked-at-every-border)
- [L-021: An event's journey, and a copy that stays inside](../learning-log.md#l-021-an-events-journey-and-a-copy-that-stays-inside)
