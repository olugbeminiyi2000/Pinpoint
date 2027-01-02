# Adding Pinpoint to your app

For comments and screenshots on any website, start with [the one-script installation](standalone.md). The guide below is the optional Next.js integration for automatic source file and line information. Use one installation method per page.

Last updated: 31 Dec 2026, Pinpoint on npm (D-207). This page takes you from nothing to your first comment on your own Next.js app, on your own computer, in about fifteen minutes. Every step says which folder it runs in. It was followed from the top on a brand-new Next.js app, and each snag met on the way was fixed in Pinpoint or is written here.

You need:

- **Node.js 20.12 or later** (22 or later if you will keep pictures in an S3 bucket, [running.md](running.md)).
- **A Next.js 16 app** with the App Router. Pinpoint works through Turbopack, Next's own bundler and its default since Next 16.

Everything comes from npm: no Git, and none of Pinpoint's source code. Two folders take part, side by side. In the examples they are called `pinpoint-server` (where Pinpoint's server is installed and keeps its data) and `my-app` (your app):

```
projects/
  pinpoint-server/   Pinpoint's server, with its comments and pictures
  my-app/            your Next.js app
```

The two parts of this page set up Pinpoint's two sides ([the two sides](running.md#the-two-sides)). Part 1 starts **Pinpoint's server**, in `pinpoint-server`: it keeps the comments and serves the inbox. Part 2 puts **Pinpoint's other side in your app**, in `my-app`: two packages that mark where each part of the page comes from, and load the comment button from the server. Your app finds the server by its address (step 7).

## Part 1: start Pinpoint's server

**1. Install the server.** In the folder that will hold both:

```
mkdir pinpoint-server
cd pinpoint-server
npm init -y
npm install @pinpointjs/server
```

**2. On npm 12 only, let SQLite finish installing.** `npm -v` says which npm you have. npm 12 skips the step that builds SQLite's driver, unless it is allowed. If yours starts with 12, in `pinpoint-server`:

```
npm install-scripts approve better-sqlite3
npm rebuild better-sqlite3
```

With npm 10 or 11, skip this step. npm 11 warns that `better-sqlite3` has install scripts "not yet covered by allowScripts", but still runs them: the warning can be ignored.

**3. Start the server.** In `pinpoint-server`:

```
npx pinpoint-server
```

It keeps comments in a SQLite file, so nothing else is needed, and says where everything is:

```
Database: SQLite 3.53.2, tested with Pinpoint.
Pictures: in the folder .../pinpoint-server/pinpoint-data/pictures.
Pinpoint server: http://localhost:3475 (local mode, this machine only).
```

Leave this terminal open: the server runs as long as it does. Its comments and pictures are in the `pinpoint-data` folder of the folder it starts in, so start it in `pinpoint-server` each time. To keep comments in another database, such as PostgreSQL, [running.md](running.md) has every choice.

**4. Add a project for your app.** Open `http://localhost:3475/inbox/` and press **Add a project**. Give:

- **Name:** what people call the app, such as My Shop.
- **Key:** short and lowercase, such as `shop`. It starts every comment's number (`SHOP-1`) and cannot change later.
- **Where the app runs:** the address you open the app at, such as `http://localhost:3000`, then press **Add**. Pinpoint works only on these addresses.

Press **Add the project**. For the Next.js integration in this guide, go to **Settings → Code for the app → Optional: source file and line for Next.js**. Copy the three pieces of code in steps 6 to 8. Skip the standalone snippet.

## Part 2: put Pinpoint's other side in your app

**5. Install the two packages.** In `my-app`:

```
npm install -D @pinpointjs/build-plugin @pinpointjs/loader
```

They are dev packages: only the build and the dev server use them.

**6. Wrap the app's config.** In `my-app`, in `next.config.ts`, import `withPinpoint` and wrap what the file exports:

```ts
import type { NextConfig } from "next";
import { withPinpoint } from "@pinpointjs/build-plugin/next";

const nextConfig: NextConfig = {
  // your settings, as before
};

export default withPinpoint(nextConfig, { project: "shop" });
```

If the file exports a function (`export default function config(phase) {...}`), wrap the function the same way: `export default withPinpoint(config, { project: "shop" })`. If some of your parts are used on many pages, name their folders, so comments point to the page's own file first: `{ project: "shop", sharedFolders: ["src/components"] }`. Nothing changes until Pinpoint is turned on in step 8: an ordinary `npm run dev` or `npm run build` is exactly as before.

**7. Start the loader.** In `my-app`, make the file `src/instrumentation-client.ts` (or `instrumentation-client.ts` beside `package.json` if your app has no `src` folder). Next runs it in the browser before the app's own code. If the file is there already, add these lines to it:

```ts
import { startPinpoint } from "@pinpointjs/loader";

startPinpoint({
  project: "shop",
  server: "http://localhost:3475",
  build: process.env.PINPOINT_BUILD_INFO,
});
```

For everyone who has not turned Pinpoint on, it checks two things and stops.

**8. Add two scripts.** In `my-app`, in `package.json`, under `"scripts"`:

```json
"dev:pinpoint": "pinpoint-build --dev next dev",
"build:pinpoint": "pinpoint-build next build"
```

These start and build the app with Pinpoint's ids: a short id on each part of the page that says where in the code it was written. Without them, nothing is stamped and comments carry no place in the code.

**9. Keep Pinpoint's files out of git.** In `my-app`, add this line to `.gitignore`:

```
.pinpoint/
```

Pinpoint keeps its working files there: a cache that makes later starts faster, the project's settings for the `pinpoint` command, and the comments it copies for agents, with their pictures.

**10. (Optional) Tell Pinpoint what the app knows.** Wherever your app knows the state a reviewer is in, such as the account or the view, pass it on; each comment then carries it:

```ts
window.__pinpoint?.setContext({ account: "Acme", view: "Monthly" });
```

The `?.` makes it do nothing when Pinpoint is off. Up to 20 short plain values ([layer 3](03-loader.md)).

## Part 3: your first comment

**11. Start the app with Pinpoint.** In `my-app`:

```
npm run dev:pinpoint
```

**12. Start a review.** From this branch's inbox, choose the project and press **Start Review**. The app opens with a round button in the bottom right corner. Press **End Review** when finished. For an older installation you can still open `http://localhost:3000/?pp=1` and sign in from the widget.

**13. Comment.** Press the blue button: the bar opens and comment mode is on. Move over the page; the part under the pointer is outlined. Click it to choose it, then right-click and choose what the comment is: Change, Bug, Question or Note. Write it and press **Send**. Pinpoint says `Sent as SHOP-1`.

**14. Read it.** In the inbox, open your project: the comment is there. Click it: it opens with the whole screen, the close-up and the page, and its **Code** tab shows the file and line of the part you chose.

## Part 4: hand comments to a coding agent

A coding agent reads a comment as a brief: what was asked, where it is in the code today, and how to see it. In `my-app`, install the `pinpoint` command:

```
npm install -D @pinpointjs/cli
```

Then

```
npx pinpoint pull
```

copies every comment into `.pinpoint/comments/`, each with its brief and pictures, and `pull SHOP-1` copies just that one. It works out the rest by itself. The project is `shop`, the name given to `withPinpoint` in step 6: starting the app in step 11 saves that name in `.pinpoint/build/settings.json`, where the command reads it. The server is the one started in step 3, at `http://localhost:3475`, unless `--server` or `PINPOINT_SERVER` gives another address. Agents that speak MCP can use Pinpoint's tools instead. In `my-app`:

```
npm install -D @pinpointjs/mcp
```

Then add this to `my-app/.mcp.json`:

```json
{
  "mcpServers": {
    "pinpoint": { "command": "node", "args": ["node_modules/@pinpointjs/mcp/bin/pinpoint-mcp.mjs"] }
  }
}
```

It names the file with `node`, not `npx pinpoint-mcp`, because on Windows an agent cannot start `npx` directly.

If your agent is Claude Code, give it Pinpoint's safety rules too. In `my-app`:

```
npx pinpoint agent-safety
```

It writes a safety skill and permission rules into `my-app/.claude/` that keep the agent to what a comment asks: no reading `.env` files, no fetching from the internet, and a question before `git push`. Commit what it writes. [Safety rules for your agent](for-developers.md#safety-rules-for-your-agent) says what each rule does.

[Layer 7](07-agents.md) explains the brief, every command and every tool.

## If something goes wrong

| What you see | Why | What to do |
|---|---|---|
| `SQLite's driver was installed without its compiled part` when the server starts | npm 12 skipped the step that builds it | Step 2, in `pinpoint-server` |
| `npx.ps1 cannot be loaded ... not digitally signed` in PowerShell | Windows' script policy blocks npm's PowerShell script | Type `npx.cmd` for `npx`: `npx.cmd pinpoint-server` |
| The comments are gone after a restart | The server was started in another folder, so it made a new `pinpoint-data` there | Stop it, and start it in `pinpoint-server` (step 3) |
| No blue button with `?pp=1` | The app was not started with the loader: `instrumentation-client.ts` is missing or in the wrong folder | It goes in `src/` when the app has a `src` folder, else beside `package.json` (step 7); restart the app after adding it |
| `Pinpoint can't connect right now.` | The server is not running, or the `server` address in `instrumentation-client.ts` is not where it runs | Check the server's terminal; with `PINPOINT_PORT` changed, change the address too |
| `Pinpoint isn't set up for this address (...)` | The app is open at an address the project does not list. `localhost` and `127.0.0.1` count as different addresses, as do different ports | Add the address in the inbox, in the project's **Settings**, under **Where the app runs**, or open the app at the address listed |
| Comments have no place in the code | The app was started with `npm run dev`, not `npm run dev:pinpoint` | Stop it and start it with `npm run dev:pinpoint` |
| `next.config already has a Turbopack rule for "*.tsx"` | Your config has a rule of its own for the same files, and Pinpoint cannot add its own beside it yet | Kept for later. Rules for other files, such as CSS or SVG, are fine beside Pinpoint's |
| `Which project? Give --project ...` from the `pinpoint` command | The command runs outside the app's folder, or the app was never started with Pinpoint | Run it in `my-app` after step 11, or add `--project shop` |
| The app's own typecheck fails on a fresh clone, about `next-env.d.ts` | Next writes that file the first time it runs | Run the app once, then typecheck |
| `Pinpoint: PINPOINT_... is not a setting Pinpoint knows` | A misspelt setting | Use the name it suggests; [running.md](running.md#every-setting) lists them all |
