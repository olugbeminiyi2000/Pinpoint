# Spikes

Short throwaway experiments that answer one risky question before real building starts (design.md section 21). Each folder keeps the code that gave the answer, so the result can be checked again. The answer itself is recorded in design-changes.md.

Spike code is not product code: it has no tests, is not part of the npm workspaces, and is not linted. The real version of anything proven here is written again, with tests, in `packages/`.

| Folder | Spike | Result |
|---|---|---|
| [stamping](stamping/) | Stamping: can a Babel plugin stamp ids through Turbopack on Next 16, and what does it cost? | D-011 |
| [component-chain](component-chain/) | Component chain: can the widget read the chain of component uses from React's tree in a production build? | D-026, D-027 |
| [server-components](server-components/) | Server components: how much screen code runs only on the server, and can its use sites reach the browser? | D-028, D-029 |
| [pictures](pictures/) | Pictures: can the browser itself take clear pictures of any page, whatever draws its charts, dialogs and pop-ups? | D-030 |
| [style-isolation](style-isolation/) | Style isolation: does a widget sit on any app without changing it, stay above its dialogs and keep them open? | D-034 |

## Stamping: how to run it again

1. `git clone --no-hardlinks <the real app's frontend folder> <scratchpad>/real-app-spike`, then `npm ci` there. Never in the real app's own folder.
2. Copy `pp-babel-plugin.cjs` and `pp-loader.cjs` into `<scratchpad>/real-app-spike/pinpoint-spike/`.
3. Compile the real build-plugin modules the spike uses into that folder, from this repo's root. Since M1 (D-042) `write-piece.ts` is retired: to rerun the spike as it was, compile `src/fs/write-atomic.ts` instead and have `pp-loader.cjs` write each piece with `writeFileAtomic` under a name of its own. The build plugin itself now does all of this: `npm run build:pinpoint` in apps/sample.
   `npx tsc packages/build-plugin/src/manifest/write-piece.ts packages/build-plugin/src/next/source-condition.ts --outDir <scratch copy>/pinpoint-spike/dist --rootDir packages/build-plugin/src --module commonjs --moduleResolution node --target es2022 --types node --skipLibCheck --esModuleInterop`
4. Add the lines in `next.config.snippet.ts` to the scratch copy's `next.config.ts`.
5. Build: `BACKEND_URL=http://localhost:8000 PINPOINT_BUILD=1 npx next build` (leave `PINPOINT_BUILD` out for the baseline). Delete `.next` and `.pinpoint-manifest` before each run. To stamp other folders, set `PINPOINT_SOURCE_FOLDERS=app,components`; a folder that does not exist stops the build.
6. Sizes: `node spikes/stamping/measure.mjs <scratch copy>`. Manifest, from this repo's root: `node --import tsx spikes/stamping/summarise-manifest.ts <scratch copy>/.pinpoint-manifest <out file>`. It stops on any broken piece.
7. Dev mode: `PINPOINT_BUILD=dev npx next dev -p 3457` (never port 3000), then open `/login`.

The stamping plugin's option `position` (environment `PINPOINT_ATTR_POSITION`) is "last" by default (D-026); "first" rebuilds the old way, to compare. Step 3 also compiles `packages/build-plugin/src/stamp/classify.ts`, which the plugin uses (D-024).

## Component chain: how to run it again

1. Do steps 1 to 6 of the stamping spike, building with `PINPOINT_BUILD=1` (production). Add `packages/build-plugin/src/stamp/classify.ts` to the `npx tsc` line of step 3.
2. Start it: `npx next start -p 3457` in the scratch copy (never port 3000).
3. Signed-out pages need nothing more. For signed-in pages, from this repo's root: `node --import tsx spikes/component-chain/sign-in.ts http://localhost:3457/login <scratchpad>/session.json`. A Chrome window opens; sign in by hand; only the session is saved. The app replaces its refresh cookie each time it is used, so the probe saves the new one back after each page.
4. Probe a page: `node --import tsx spikes/component-chain/probe.ts <url> <manifest.json> <scratch copy> <out.json> [<scratchpad>/session.json]`. It waits until no loading spinner (`aria-busy="true"`) is left, runs the real chain reader on every stamped element and prints a summary and the longest chains as files and lines. `PROBE_CLICK='<css selector>'` clicks something first, such as a button that opens a pop-up.
5. To compare attribute positions, build again with `PINPOINT_ATTR_POSITION=first`, probe the same pages, and compare chains element by element: the ids are the same in both builds.
6. Delete the scratch copy and the session file when done.

## Server components: how to run it again

1. **Count** (read only, any Next app with `src/app`): `node --import tsx spikes/server-components/count.ts <app folder>`. It follows imports from the page and layout files, stopping at `"use client"`, and says which component uses in server code are visible in the browser and which are not.
2. **The pass-on** is the stamping plugin's option `serverUses`, on by default; build with `PINPOINT_SERVER_USES=off` to compare. Step 3 of the stamping spike must also compile `packages/build-plugin/src/stamp/server-uses.ts`.
3. **A server-first test app:** a small made-up Next 16 app with `cacheComponents: true` in `next.config.ts` and, in `src/`, server components that cover: one used several times, one inside another, one returning a client component, a fragment, a condition, one returning only `children`, an async one and a `"use cache"` one. Build it stamped with the pass-on on and off, probe both with the component-chain probe and compare. The page's size is in `.next/server/app/index.html` and `index.rsc`.
4. **On the real app:** the component-chain steps, with the pass-on on. The probe lists console errors; a 401 from `/api/v0/auth/refresh` on a signed-out page is the app's normal session check.

## Pictures: how to run it again

1. **Test page** (every way a page draws things, no chart or UI library): `node --import tsx spikes/pictures/serve.ts` serves it on port 3458, with port 3459 playing "another site". To give the long table a web font, set `PICTURES_WEB_FONT` to any `.woff2` file kept outside the repo. Then `node --import tsx spikes/pictures/take.ts spikes/pictures/test-cases.json <scratchpad>/pictures-test`.
2. `take.ts` opens each case in Chrome, takes Chrome's own screenshot (the ground truth) and our in-browser picture (`capture.js`, the same moment), and prints per element the share of pixels that differ. It saves `reference.png`, `picture.png`, `diff.png` (differing pixels in red), `screen.webp` and one close-up per element, as they would be stored.
3. **A case** names a page, steps (`click`, `hover`, `fill`, `select`, `press`, `scroll`, `scrollAll` with a fraction, `wait`) and the elements to score. `"keepWebGL": false` shows WebGL without the loader's fix; `"scale": 2` takes a sharp picture; `"survey": true` lists what a page holds instead (charts by how they are drawn, openers, sticky elements, scrollable areas, fonts); `"inspect": "<selector>"` lays the copy out in a hidden frame and prints where those elements land in it and on screen.
4. **Switches**, to measure each technique by turning it off: `PICTURES_NO_PRUNE` (copy off-screen contents too), `PICTURES_KEEP_VARIABLES` (copy style variables), `PICTURES_NO_LINE_KEEP`, `PICTURES_NO_COLUMN_KEEP`, `PICTURES_NO_MEDIA_PATCH` (the library as published). `PICTURES_STAGES=1` prints the library's own stage times.
5. **On a real app** (the real app here): a production build of a scratch copy on port 3457 (component-chain steps 1, 2 and 3, `PINPOINT_BUILD` not needed). Sign in once in a kept Chrome: `PP_EMAIL=... PP_PASSWORD=... node --import tsx spikes/pictures/keep-browser.ts <url> 9333 <scratchpad>/chrome-profile` (a dev account only; the values are read from the environment and never written down). Then run `take.ts` with `cdp:9333` as its third argument and `SIGNED_IN_SELECTOR` set to an element only a signed-in page has. Every page waits for that element and for the app's loading marks; a run stops at once if the app refuses its session.
6. **Do not close a tab while the app renews its session.** The real app's sign-in renews on every page and refuses a renewal used twice; closing tabs mid-renewal signed the browser out. `take.ts` waits for the app's sign-in requests to finish before closing a tab.
7. Stop the test server and the kept Chrome, and delete the scratch copy, the Chrome profile and the pictures when done. Pictures of a real app stay on the machine, never in the repo.

## Style isolation: how to run it again

1. `node --import tsx spikes/style-isolation/serve.ts` serves the hostile test page and a blank page on port 3470, and the widget's fonts on port 3471 with permission for other sites to read them (CORS). The fonts come from `node_modules` (`inter-ui`, `@fontsource-variable/jetbrains-mono`).
2. **Test page:** `node --import tsx spikes/style-isolation/check.ts <scratchpad>/iso-out [variants]`. With no variants it runs them all: `full`, then each technique switched off (`no-shadow`, `no-reset`, `no-own-vars`, `no-top-layer`, `hint-popover`, `under-body`, `no-shield`, `no-inert-guard`, `under-body-no-inert-guard`, `no-into-modal`, `no-into-popover`) and `naive` (all off). `full` must pass everything; each other variant must fail the check its technique is for (D-034).
3. **What it checks:** the widget's solid parts against the same widget on a blank page; every app element's worked-out styles with and without the widget, idle and while a comment is typed; five overlays kept open while the widget takes typing, Esc is pressed in it and something inside them is picked without being pressed; the fonts loaded, and the system font used when they are blocked.
4. **On a real app** (the real app here): the scratch build and kept Chrome of the pictures steps 5 and 6. Then `SIGNED_IN_SELECTOR=<selector> node --import tsx spikes/style-isolation/check-app.ts <cases.json> <out> cdp:9333`. The cases file lists `base`, and `pages` with `name`, `path` and `overlays` (`open`: selectors clicked in turn, `isOpen`: a selector present while open, `pick`: a selector inside it to pick). Each page waits until it has settled (fonts in, no request waiting, unchanged for a second) and reads the app three times to set aside what changes by itself.
5. Stop the test server and the kept Chrome, and delete the scratch copy, the Chrome profile and the screenshots when done.
