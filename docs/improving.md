# Improving Pinpoint

> **For:** anyone changing Pinpoint itself. **Where:** Pinpoint's folder on your computer. **You need:** Node.js 20.12 or later (22 or later for pictures in an S3 bucket), Git, and Docker for the default database and the tests on every database.

To improve Pinpoint you first need to see it work. Run the sample shop ([Try it on the sample shop](try-the-sample.md)) and a team server ([A team server on your computer](team-on-your-computer.md)) before changing anything: every part below shows up in them.

## Where each part lives

| Folder | What it is | Side | Explained in |
|---|---|---|---|
| `packages/build-plugin` | Stamps an id on every part of the app when it is built, and writes down where each comes from | In your app, when it is built | [Layer 1](01-build-plugin.md), [Layer 2](02-manifest.md) |
| `packages/loader` | The tiny script in every page of the app; for anyone who has not turned Pinpoint on, it checks two things and stops | In your app | [Layer 3](03-loader.md) |
| `packages/widget` | What the reviewer sees: choosing, the comment form, pictures, pins, threads | In your app's page, fetched from the server | [Layer 4](04-widget.md) |
| `packages/server` | The API, sign-in, the database and pictures, and serving the widget and the inbox | The server | [Layer 5](05-server.md), [Layer 6](06-storage.md) |
| `packages/inbox` | The inbox web app | Served by the server | [The inbox](inbox.md) |
| `packages/cli`, `packages/mcp` | The `pinpoint` command and the agent tools | Each developer's computer | [Layer 7](07-agents.md) |
| `packages/line-map` | Follows a comment's line to where it is in today's code, with git | Each developer's computer | [Layer 7](07-agents.md) |
| `packages/shared` | The shapes every part agrees on, the brief's text, finding a part again | All of them | the layers that use it |
| `apps/sample` | The sample shop, for trying and testing | An app with Pinpoint's side in it | [Try it on the sample shop](try-the-sample.md) |
| `e2e` | Tests in a real browser, on the sample shop and the server together | Both | below |
| `deploy`, `docker`, `Dockerfile` | The compose files, the local databases, the Docker image | The server | [With Docker](running.md#with-docker-one-image) |
| `site` | This docs site, made from `docs/` | Neither | `site/README.md` |
| `spikes` | The first trials of each unproven idea, kept so their results can be checked again | Neither | [What the spikes found](spikes.md) |

Inside each package: one kind of thing per file, and its tests in `__tests__` beside the code.

## Running it while you change it

- **The server** runs from the source code: `npm run server` in Pinpoint's folder. Restart it after changing the server. It builds the inbox again each time it starts.
- **The widget** is served from its built file: after changing it, run `npm run build -w @pinpointjs/widget` and reload the app's page. The server reads the file on every request, so it needs no restart.
- **The sample shop** runs with `npm run dev:pinpoint` in `apps/sample`, which first builds the build plugin, the loader and the widget.

## The tests

| Command | Runs | When |
|---|---|---|
| `npm run test:quick` | Every unit and server test, without the sample shop's real build | While changing something: the tests of what you changed |
| `npm test` | The same, then a real build of the sample shop checking every id leads to its exact place in the code | Before you finish |
| `npm run lint`, `npm run typecheck` | The code's style and its types | Before every commit |
| `npm run test:stores` | The server's tests on every database: SQLite, PostgreSQL, MySQL, TiDB, SQL Server and MongoDB, each in Docker | After changing how anything is stored |
| `npm run test:account` | The same tests on a real hosted account ([Testing on real accounts](accounts/neon.md)) | Before saying a hosted service works |
| `npm run test:e2e` | Whole flows in a real browser, on the sample shop and the server | After changing the widget, the loader or the flow |

The server's tests use a real database: start it first with `npm run db:up`. The browser tests reuse the server and the sample shop when they already run, and start them otherwise.

The browser tests run in Chrome. To run them as Safari, set `PP_E2E_BROWSER=webkit` (or `firefox`). In WebKit, three files are left out, each saying why: they send a picture through Playwright's request interception, and WebKit's interception drops a picture's body. Pictures in WebKit are still checked, without interception.

**A test counts only if it can fail.** After writing one, break the code it checks on purpose and run it: it must fail, and say why. Then put the code back. A test that still passes with the code broken checks nothing.

## Explanations of the code

Pinpoint's code has no comments explaining it. The explanations are notes kept beside it with [Rapid Docs](https://github.com/olugbeminiyi2000/rapid-docs), in the `.rapid-docs/` folder: one JSON file for each code file. Each note is attached to the exact part it explains, a function, a list or a call, by the part's shape rather than its line number. It stays attached when the code around it moves, and it is flagged when the part itself changes, so an explanation never silently goes out of date.

To read and write them, install both:

- **The VS Code extension.** Download the latest `.vsix` from [Rapid Docs' releases](https://github.com/olugbeminiyi2000/rapid-docs/releases/latest). In VS Code, open Extensions, then the **...** menu, then **Install from VSIX...**, and pick the file. Open a file of Pinpoint: its notes list in the sidebar, and a part whose code changed shows in the Problems panel.
- **The MCP server**, so your coding agent reads and writes the notes too. With Claude Code:

```
claude mcp add rapid-docs -- npx -y rapid-docs-mcp-server
```

Notes are welcome in a contribution but not required: the maintainer keeps every part of the code noted, the import lines included. If you change a part that has a note, updating it helps; if code you add needs explaining, write a note rather than a comment. Only lines a tool reads stay in the code, such as `eslint-disable`.

## How a change is made

Pinpoint keeps a record of why it is the way it is. A change goes into all of it:

1. **The design** ([design.md](../design.md)) always says how Pinpoint works now. Change it there.
2. **The decision** goes into [design-changes.md](../design-changes.md) as the next D-number: what changed, why, what it affects, and who decided.
3. **The layer's page** in `docs/` says what exists today; each ends with "How to change or replace it", the place to start.
4. **A new general idea** behind the change gets a learning card in [learning-log.md](../learning-log.md), explained from the ground up.
5. **The tests**, each proven by breaking the code on purpose.

Every abbreviation and code these files use is in [Words and abbreviations](words.md).

## Publishing a version

Pinpoint's five public packages go to npm from a commit, as copies made in Docker: [Publishing a version on npm](releasing.md).
