# Spike results

Last updated: 13 Dec 2026, after the style-isolation spike.

A **spike** is a short, throwaway experiment that answers one risky question before real building starts. Pinpoint had five, one for each idea it could not work without. All five answered yes. Each was run on a made-up test page built to cover every case, and on a production build of a real app (the real app), and each fix was shown failing before it was fixed. The full record of each is in [design-changes.md](../design-changes.md); the code that gave each answer is in [spikes/](../spikes/README.md).

| Spike | Question | Answer |
|---|---|---|
| Stamping | Can the build write an id onto every element of a real app? | Yes, about +10% browser code, review builds only |
| Component chain | Can the widget read where each component around an element was used? | Yes, all 385 elements of a dashboard in 3.8 ms |
| Server components | Can it also see uses of components that run only on the server? | Yes, after a change to the build |
| Pictures | Can the browser take a clear picture of any page by itself? | Yes, with repairs, in 1.5 to 4.5 s |
| Style isolation | Can the widget sit on any app without changing it, and keep its dialogs open? | Yes, nothing on the app changed |

## Stamping

**Question.** Can a build step write a short id onto every tag of a real app, through Next 16's own build tool (Turbopack), and what does it cost?

**Answer: yes** (D-011).

- 564 files stamped, 18,685 tags, no two ids alike. In development the ids are readable (`auth-card.tsx:52:4`); in production they are 10 random characters, so no file path reaches the page.
- **Cost:** the browser's code grew by about 10% once compressed, and the build by under a minute. Too much for what clients use, so ids are stamped only in review builds.
- **Three traps** that silently break stamping were found and written into the design: how the files are chosen, how they are named, and where the step lives.
- **Fixed on the way:** a file built for the server and the browser at the same moment wrote its notes over itself once in 564 times. Each note is now written under a temporary name and then renamed.

See [Layer 1: the build plugin](01-build-plugin.md) and [L-003: Babel and JSX transforms](../learning-log.md#l-003-babel-and-jsx-transforms).

## Component chain

**Question.** When a reviewer picks an element, can the widget read every place where the components around it were used, from React's own tree, in a production build?

**Answer: yes** (D-027).

- Sign-in page 23 of 23 elements, a full dashboard 385 of 385, and a pop-up drawn at the end of the page 32 of 32: each chain led back to the right lines. The longest was checked line by line.
- **Fast:** chains up to 26 uses long, all 385 read in 3.8 ms.
- **Fixed on the way:** written first on a tag, an id was overwritten by a wrapper component passing its own props on, and 383 of 385 chains lost a step. Written last, none did (D-026).
- **The gap it found:** components that run only on the server leave nothing in the browser's tree. That became the next spike.

See [Layer 4: the widget](04-widget.md) and [L-004: React fibers](../learning-log.md#l-004-react-fibers-reacts-own-tree).

## Server components

**Question.** How much of an app runs only on the server, and can the build carry those components' use ids to the browser without wrapping anything?

**Answer: yes** (D-029).

- **How it works:** each server component copies the use id it was given onto the tags it returns, as `data-pp-sc`. The widget reads it beside the ids in React's tree.
- **On a made-up server-first app:** without it, 29 of 32 elements had no use in their chain; with it, every use was found, and five uses of the same card were told apart.
- **On the real app:** only 8 of its component uses were hidden (it puts almost everything in client components). All are found now, and the dashboard still reads all 385.
- **Cost:** about 10% more page HTML on a page made almost entirely of server components; review builds only.
- **Still not seen:** the root layout and pages, which Next draws itself, and a component that returns only its children. The brief says so and lists where those components are used.

See [L-013: Server components and client components](../learning-log.md#l-013-server-components-and-client-components).

## Pictures

**Question.** Can the browser itself take a clear picture of what the reviewer sees, whatever draws the page's charts, dialogs and pop-ups, with no permission window? At what size and speed?

**Answer: yes, with repairs** (D-030).

- **Measured against Chrome's own screenshot of the same moment.** Test page: charts 0.3 to 0.9% of pixels differ, pop-ups 0.0%, dialogs 0.4%. The real app: charts 0.4 to 2.8%, seven dialogs 1.5 to 3.7%, menus under 2%, long tables up to 7%, mostly soft text edges.
- **The repairs:** a copy of a page loses its scroll positions, typed values, sticky headers and raised dialogs. Each is read from the live page first and written onto the copy.
- **Three faults found on the real app and fixed:** labels wrapping onto two lines, table columns changing width, and an empty drop-down.
- **Speed:** 6 to 26 s a picture as the library was published; 1.6 to 3.7 s after copying only what is on screen and skipping the page's style variables.
- **Size:** a whole screen 22 to 85 KB.
- **Cannot be copied, by browser rule:** images and frames from another site, and a plain drop-down's open list. They show as labelled boxes, never as blanks.
- **Still to prove (D-031):** Firefox and Safari, phone and tablet sizes, and pages that change while the picture is taken. These are checks for M1.

See [L-014: How a page becomes a picture inside the browser](../learning-log.md#l-014-how-a-page-becomes-a-picture-inside-the-browser).

## Style isolation

**Question.** Can the widget sit on any app without changing how it looks or behaves, stay above its dialogs and pop-ups, and keep a dialog open while the reviewer picks something inside it and types a comment?

**Answer: yes** (D-034).

**On the real app**, on four of its pages:
- none of 470 to 1,382 elements changed when the widget was added, or while a comment was typed;
- nothing on screen outside the widget changed;
- the widget looked exactly as it does on a blank page;
- the account menu, two Explain dialogs, a filter list and an export menu all stayed open while something in them was picked and a comment typed.

**The protections**, each switched off on the test page to show what breaks without it:

| Protection | What it does | Switched off |
|---|---|---|
| Sealed box (Shadow DOM), its outer element reset | The app's styles cannot reach the widget, and the widget's cannot reach the app Without the box, 13 of the app's elements changed; without the reset, the widget looked 2% different |
| The widget's own colours and sizes | The app's style variables pass into the box, so the widget sets its own | The widget looked 93% different |
| Placed under `<html>`, not `<body>` | Out of reach of zoom on `<body>` and of dialogs that switch off everything in it | The widget came out a different size |
| In the browser's top layer | Above every dialog and popover, which no `z-index` can beat | A pop-up covered the toolbar, and a pick pressed its button |
| Event shield | The app never hears clicks, focus or keys inside the widget, so its dialogs never think someone clicked outside them | A dialog and a menu closed |
| Switched-off guard | Undoes a dialog library switching the widget off | A dialog failed, when the widget sat under `<body>` |
| Moving into the browser's own dialog or popover | The browser makes everything outside them unclickable; no script can change that | The browser's dialog and popover failed |

**Fonts:** Inter and JetBrains Mono are added through the browser's font list under names only Pinpoint uses, so no style is added to the app. If an app blocks them, the system font is used.

**Three false alarms, from measuring rather than from the widget:**
- A toolbar picture taken one pixel off.
- A table that arrived from a slow backend after the "before" reading.
- Chrome reporting an automatic margin as "0px" until the page was laid out again.

The check now waits until a page has settled and allows for the margin reading.

See [Layer 4: the widget](04-widget.md) and [L-005: Shadow DOM](../learning-log.md#l-005-shadow-dom).

## What comes next

With all five answered, nothing in the design rests on an unproven idea. **M1** rebuilds each proven part properly, with tests, on a sample app: the build plugin, the loader, picking and the comment form, pictures (with the three checks above), and the server that stores comments.
