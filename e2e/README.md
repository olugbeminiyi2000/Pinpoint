# e2e

Playwright tests of the whole flow: the sample app, Pinpoint and the server together, in a real browser (design.md 20). Also the React guard.

## Running

```
npm run test:e2e
```

They reuse the sample app on port 3461 and the server on port 3475 when they already run, and start them otherwise. That server keeps its comments in its usual database, so the tests' comments land there.

### A round of its own

To run them beside a working session, without touching it or its data, give other ports:

```
PP_E2E_APP_PORT=3464 PP_E2E_SERVER_PORT=3483 npm run test:e2e
```

Both are then always started by the tests, never reused: the server in local mode on a new SQLite database and pictures folder in the computer's temporary folder, and the sample app built into a folder of its own (`.next-own-e2e`) and told where that server is. Before the tests, the sample project is given the app's address. The team servers some tests start are told the same. `PINPOINT_WIDGET_DIR` and `PINPOINT_INBOX_DIR` choose which built widget and inbox the servers hand out (by default `packages/widget/dist` and `packages/inbox/dist`, so build them first). Start the sample with `npm run dev:pinpoint` in apps/sample: plain `npm run dev` gives pages without stamps, and the guard says so. One browser at a time, about two minutes.

A failed test leaves a trace in `test-results/` (`npx playwright show-trace <file>`).

## The tests

| File | What it checks |
|---|---|
| `comment.spec.ts` | Choose a part, comment through the right-click menu, read the comment back from the server (place in the code, owners, both pictures) and open its saved page; Enter and Esc |
| `words-and-area.spec.ts` | Words highlighted outside comment mode, with the close-up only; an area dragged in comment mode |
| `dialog.spec.ts` | A comment inside the app's dialog: it stays open, and choosing a button does not press it |
| `pinpoint-down.spec.ts` | The server unreachable, and Pinpoint not woken: the app works, with no errors |
| `chain-later.spec.ts` | A part chosen before React has taken over the page (its library held back) is still saved with its chain and owners |
| `react-guard.spec.ts` | The sample runs on the React and Next.js Pinpoint is checked against (or the app named by `PINPOINT_TEST_HOST_APP`); React still keeps the links Pinpoint reads; a comment still has its chain and owners |
| `key-flow.spec.ts` | On a team server of its own: Ada makes a key in the inbox's Keys tab and copies it; she comments from the widget; her agent (the real MCP program with the key) finds, reads, claims, replies and marks it fixed; the saved page and thread say "Ada's agent"; the key shows as used; turned off, it is refused |
| `review-and-deploy.spec.ts` | A review build of the sample (`npm run build:pinpoint`, ids that say nothing) served on its own; a comment made on it has no place in the code until CI's key uploads the build's file list, then has its drawn and leading places; two comments fixed, one by a commit saying "Fixes N", one marked fixed by an agent with its commit, both go live when that commit is deployed, and a second deploy of it changes nothing |
| `m4-flow.spec.ts` | A comment made on the app is found on the inbox's comments page by a search with a typing mistake, claimed, seen on the board among those being worked on, and opened in the app again with Open in app: its part flashes, its pin shows it in progress, the pins panel opens on it, and `pp_open` leaves the address; the inbox switched to dark stays dark after a reload |
| `invite-flow.spec.ts` | Ada invites someone as a Reviewer from the People tab and copies the link; Grace opens it in a browser of her own, sees who invited her and as what, makes her account and joins; she sees only the Keys tab and the server refuses her the settings; Ada sees her as a Reviewer; the link works once; Grace signs in again with her new password |

`tests/pinpoint.ts` holds what they share: opening a page once the app has started, choosing a part, sending, and reading back what the server saved.

`tests/team-server.ts` starts a team server of the test's own on a throwaway database and port, makes the first Owner, has the browser hand what the sample app asks of port 3475 to it, and signs the widget in. Playwright sends a routed request again with all of its browser context's cookies, which a real browser would not send from the app's page, so a test that signs in to the inbox gives the app a browser context of its own. `tests/agent-folder.ts` makes the throwaway git folder an agent works in.
