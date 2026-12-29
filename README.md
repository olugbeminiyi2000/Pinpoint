# Pinpoint

[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue?style=flat)](LICENSE) [![Built with Claude Code](https://img.shields.io/badge/built_with-Claude_Code-D97757?style=flat)](#built-with-claude)

**Comment on the running app. It lands on the line of code.**

The docs: **<https://olugbeminiyi2000.github.io/Pinpoint/>**

Pinpoint lets the people who review a web app, such as a project manager or the app's owner, point at any part of the running app and say what should change. Each comment carries what a developer, or their coding agent, needs to act on it: the page and its state, pictures, the app's version, and the source file and line that drew the part. The developer's agent reads the comment as a brief, makes the change, and marks it fixed. The reviewer is told when the fix is live and checks it in one click.

It works on Next.js 16 apps (App Router, Turbopack).

## The two sides

| Side | What it is | Where it runs |
|---|---|---|
| **In your app** | Two dev packages: a build plugin that writes down where each part of the page comes from as the app is built, and a loader that brings in the comment button for reviewers who turn Pinpoint on | Inside your app, wherever it runs |
| **Pinpoint's server** | One program: it keeps comments in a database and pictures in a folder or a bucket, hands the comment button to your app, and serves the inbox where the team reads comments | On your computer, or on a hosting service for a team |

Developers and their agents read comments from the server with the `pinpoint` command or Pinpoint's MCP tools.

## Try it

You need Node.js 20.12 or later and Git. Get Pinpoint once:

```
git clone https://github.com/olugbeminiyi2000/Pinpoint.git pinpoint
cd pinpoint
npm install
npm run build -w @pinpointjs/widget
```

Then start each side in a terminal of its own. First Pinpoint's server, in `pinpoint`, keeping comments in a SQLite file. On macOS and Linux:

```
PINPOINT_DATABASE_URL=sqlite:.data/pinpoint.db npm run server
```

In PowerShell:

```
$env:PINPOINT_DATABASE_URL="sqlite:.data/pinpoint.db"
npm run server
```

Then the sample shop, which has Pinpoint's side in it, in `pinpoint/apps/sample`:

```
npm run dev:pinpoint
```

Open `http://localhost:3461/?pp=1`, press the blue button, choose a part of the page and send a comment. Read it in the inbox at `http://localhost:3475/inbox/`. [Try it on the sample shop](docs/try-the-sample.md) walks through every step, and the [Quickstart](docs/adding-to-your-app.md) puts Pinpoint in your own app.

## Documentation

The docs live in [`docs/`](docs/), and the docs site is made from them (`site/`).

| You want to | Read |
|---|---|
| Know why Pinpoint exists, and whether you need it | [Why Pinpoint](docs/why.md) |
| Run it on your computer, with any database | [How Pinpoint runs](docs/running.md) |
| Keep comments and pictures on hosted services | [Hosted services](docs/running.md#on-hosted-services), then a page for each service in [`docs/hosted/`](docs/hosted/) |
| Set it up for a team on the internet | [For a team](docs/for-a-team.md) |
| Comment, work on comments, or run the inbox | [Commenting on the app](docs/for-reviewers.md), [Working on comments](docs/for-developers.md), [The inbox](docs/inbox.md) |
| Look up a command or a setting | [Commands](docs/commands.md), [Every setting](docs/running.md#every-setting) |
| Understand how it works, layer by layer | [How Pinpoint works](docs/README.md) |
| Change Pinpoint itself | [Improving Pinpoint](docs/improving.md) |

The whole design is in [design.md](design.md), and every decision since, numbered D-001 onward, in [design-changes.md](design-changes.md).

## Status

Pinpoint works end to end and is tested on six databases. It is not yet published on npm: your app installs packages made from this repository (`npm run pack:host`). Publishing, a hosted docs site and a step-by-step team deployment guide are under way.

## Licence

MIT: use, change and share Pinpoint freely, keeping the copyright notice. The full text is in [LICENSE](LICENSE).

## Built with Claude

Pinpoint was designed and built by its author together with Claude, Anthropic's AI model, working in Claude Code: the design, the code, the tests and the docs. Pinpoint is an independent project, not made, endorsed or supported by Anthropic.
