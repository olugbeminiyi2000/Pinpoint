# Pinpoint

[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue?style=flat)](LICENSE) [![Built with Claude Code](https://img.shields.io/badge/built_with-Claude_Code-D97757?style=flat)](#built-with-claude)

**Comment on the running app. Give your developers the context to fix it.**

The docs: **<https://olugbeminiyi2000.github.io/Pinpoint/>**

Pinpoint lets the people who review a web app, such as a project manager or the app's owner, point at any part of the running app and say what should change. Each comment carries page details, an anchor to the part and available pictures. The optional build integration adds the app's version and the source file and line that drew the part. The developer they tag reads it as a brief and makes the change, by hand or with a coding agent, and marks it fixed. With deployment reporting configured, the reviewer sees when the fix is live and checks it in one click.

Register any website and add one script for comments, screenshots and page context. Exact source file and line information is an optional integration for Next.js 16 apps (App Router, Turbopack).

## Review any website with one script

Run Pinpoint inside your company, register the application in the inbox and add the generated script to its shared layout once. Invited reviewers sign in to Pinpoint, choose the project and press **Start Review**. The app opens in a new tab ready for feedback. **End Review** closes Pinpoint on that page and keeps the reviewer signed in to the inbox.

See [the standalone website quickstart](docs/standalone.md) for self-hosting, frontend installation and the test command. Registration alone leaves your application unchanged. Its developer deploys the snippet once.

## The two sides

| Side | What it is | Where it runs |
|---|---|---|
| **In your app** | One script loads the widget for reviews. The optional Next.js integration also records source locations. | Inside your app, wherever it runs |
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

Open the [local inbox](http://localhost:3475/inbox/), choose the sample shop and press **Start Review**. Press the round Pinpoint button, choose part of the page and send a comment. Read it in the inbox. [Try it on the sample shop](docs/try-the-sample.md) walks through every step.

## Put it in your own app

For the one-script installation and **Start Review**, [run the server from this branch](docs/standalone.md). The published npm packages support the separate Next.js integration. Install its server in a folder of its own.

```
npm install @pinpointjs/server
```

Your app, in its own folder, installs two dev packages:

```
npm install -D @pinpointjs/build-plugin @pinpointjs/loader
```

The [Quickstart](docs/adding-to-your-app.md) takes you from there to your first comment, in about fifteen minutes.

| Package | What it is |
|---|---|
| [`@pinpointjs/server`](https://www.npmjs.com/package/@pinpointjs/server) | Pinpoint's server, with the inbox (`npx pinpoint-server`) |
| [`@pinpointjs/build-plugin`](https://www.npmjs.com/package/@pinpointjs/build-plugin) | Marks where each part of the page comes from, as your app is built |
| [`@pinpointjs/loader`](https://www.npmjs.com/package/@pinpointjs/loader) | Brings in the comment button for reviewers who turn Pinpoint on |
| [`@pinpointjs/cli`](https://www.npmjs.com/package/@pinpointjs/cli) | The `pinpoint` command, for reading and working on comments |
| [`@pinpointjs/mcp`](https://www.npmjs.com/package/@pinpointjs/mcp) | Pinpoint's tools for coding agents that speak MCP |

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
| Change Pinpoint itself | [Improving Pinpoint](docs/improving.md); the code is explained in [Rapid Docs](https://github.com/olugbeminiyi2000/rapid-docs) notes, not comments |

The whole design is in [design.md](design.md), and every decision since, numbered D-001 onward, in [design-changes.md](design-changes.md).

## Status

Pinpoint works end to end, is tested on six databases and in Chrome and WebKit (Safari's engine), and it is on npm (0.2.0 of the server, the CLI and the MCP server, with the safety rules for coding agents). The docs are online, and [For a team, on the internet](docs/for-a-team.md) takes a team from nothing to Pinpoint online, as followed for its own live demo on Google Cloud Run with Neon.

## Licence

MIT: use, change and share Pinpoint freely, keeping the copyright notice. The full text is in [LICENSE](LICENSE).

## Built with Claude

Pinpoint was designed and built by its author together with Claude, Anthropic's AI model, working in Claude Code: the design, the code, the tests and the docs. Pinpoint is an independent project, not made, endorsed or supported by Anthropic.
