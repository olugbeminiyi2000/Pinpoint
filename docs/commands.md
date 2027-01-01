# Every command

Every command Pinpoint has, and every tool it gives a coding agent, in one place. Each comes from the program's own help, so the two say the same.

## In your app's folder: `pinpoint`

The `pinpoint` command works on review comments from the terminal. Install it in your app's folder with `npm install -D @pinpointjs/cli`, then run it there: `npx pinpoint pull`.

| Command | What it does |
|---|---|
| `pinpoint pull` | Copies comments into `.pinpoint/comments/` (only new or changed ones), each with its brief. Narrow it with `--status open,in_progress`, `--kind bug,change`, `--page /products`, `--file src/folder`, or `--mine` for the ones you (or, with `--agent`, the agent) have claimed |
| `pinpoint pull NUMBER` | Copies that one comment, with its brief and its pictures |
| `pinpoint brief NUMBER` | Shows one comment's brief, with today's lines |
| `pinpoint claim NUMBER` | "I am working on it": the comment moves to In progress |
| `pinpoint unclaim NUMBER` | Lets it go again |
| `pinpoint reply NUMBER "text"` | Adds a reply to the comment's thread |
| `pinpoint answer NUMBER "text"` | Answers a question, which closes it |
| `pinpoint fixed NUMBER "what was changed" [--commit HEAD]` | Links the commit that fixed it, with a note in plain words |
| `pinpoint wont-do NUMBER "why"` | Marks it as not going to be done, with the reason, which closes it |
| `pinpoint hook install` | Adds a git hook: after each commit, a message with `Fixes SAMPLE-12` links that commit as the fix of SAMPLE-12, and other comment numbers in the message are mentioned in their threads |
| `pinpoint hook remove` | Takes the hook out again |
| `pinpoint agent-safety` | For Claude Code: writes Pinpoint's safety skill in `.claude/skills/pinpoint-safety/` and adds permission rules to `.claude/settings.json`, keeping what is there: no reading `.env` files, no `curl`, `wget` or web fetches, no editing these rules, and a question before `git push` ([Safety rules for your agent](for-developers.md#safety-rules-for-your-agent)) |
| `pinpoint upload-build` | Sends the review build just made (`pinpoint-build next build`) to the server, so comments made on it get their files and lines. The build robot (CI) runs it, with a CI key |
| `pinpoint deploy --env demo [--commit HEAD]` | Tells the server that commit is now on `demo` (or `production`): fixed comments whose fix went out become live, and `Fixes SAMPLE-12` in the commits that went out links those fixes. The build robot runs it after each deploy, with a CI key |

Every command also takes:

| Option or setting | What it gives |
|---|---|
| `--project KEY` | The project; without it, the one your app's Pinpoint settings name |
| `--server URL` | The Pinpoint server; without it, `PINPOINT_SERVER`, else `http://localhost:3475` |
| `--dir FOLDER` | Your app's folder; without it, the current folder |
| `--agent` | Recorded as the agent, not as you (on a server in local mode) |
| `PINPOINT_KEY` | A key made in the inbox, on the project's **Keys** page. A team server needs one; what is done with it shows as your agent's |

## For a coding agent: Pinpoint's tools

An agent that speaks MCP gets the same work as tools. Install them in your app's folder with `npm install -D @pinpointjs/mcp`, and add Pinpoint's MCP server to your app's `.mcp.json` ([Quickstart](adding-to-your-app.md#part-4-hand-comments-to-a-coding-agent), part 4).

| Tool | What it does |
|---|---|
| `list_comments` | Lists this app's review comments, newest first, filtered by status, kind, page, file or folder, or the ones the agent has claimed |
| `get_brief` | One comment as a brief: what was asked, where it is in today's code, what was on screen, the data behind it, how to get there, and its thread |
| `get_picture` | One of the comment's pictures, as the reviewer saw the page: the close-up of the part they chose, or the whole screen |
| `claim` | Marks the comment as being worked on by the agent, so nobody else takes it |
| `unclaim` | Lets go of a comment the agent cannot finish, so it is open again |
| `reply` | Adds a reply to the thread: a question for the reviewer, or what the agent found |
| `mark_fixed` | Links the commit that fixed a claimed comment, with a short note |
| `answer` | Answers a question, which closes it. With the default roles an agent may not: it replies with the suggested answer, and a person decides |
| `wont_do` | Marks a comment as not going to be done, which closes it. With the default roles an agent may not: it replies with the reason instead |

## Building your app: `pinpoint-build`

| Command | What it does |
|---|---|
| `pinpoint-build --dev next dev` | Runs your app's dev server with Pinpoint: every part gets its id. Your app's `dev:pinpoint` script ([Quickstart](adding-to-your-app.md), step 8) |
| `pinpoint-build next build` | A review build, for a demo site: short ids that say nothing, and the list of where each part comes from kept apart, for `pinpoint upload-build` to send to the server. [Layer 1](01-build-plugin.md) explains both |

An ordinary `next build` stays exactly as without Pinpoint.

## On the server's computer: `pinpoint-server`

| Command | What it does |
|---|---|
| `pinpoint-server` | Starts the server. Installed from npm: `npx pinpoint-server`, in the folder it is installed in. From the source code: `npm run server` in Pinpoint's folder |
| `pinpoint-server reset-password EMAIL` | Prints a one-time link with which that person chooses a new password |
| `pinpoint-server make-owner EMAIL` | Makes that person an Owner |

Installed from npm, run the last two in the server's folder: `npx pinpoint-server reset-password ada@example.com`. From the source code, run them in `pinpoint/packages/server`: `node --import tsx src/main.ts reset-password ada@example.com`. In the Docker image: `docker exec <container> node --import tsx src/main.ts reset-password ada@example.com`. Both use the same settings as the running server, so they reach the same database.

## In Pinpoint's folder: `npm run`

| Command | What it does |
|---|---|
| `npm run server` | Starts the server from the source code |
| `npm run db:up`, `npm run db:down` | Starts and stops Pinpoint's own PostgreSQL in Docker, the default database |
| `npm run build -w @pinpointjs/widget` | Builds the widget, which the server hands to apps |
| `npm run build -w @pinpointjs/inbox` | Builds the inbox (the server also builds it when it starts) |
| `npm run pack:host` | Makes copies of the build plugin and the loader from the source code, for trying changes to Pinpoint in an app outside its folder before they are published |
| `npm run pack:release` | Makes the five copies that are published on npm ([Publishing a version](releasing.md)) |
| `npm test`, `npm run lint`, `npm run typecheck` | Pinpoint's own tests and checks |
| `npm run test:stores`, `npm run test:account`, `npm run test:e2e` | The tests on every database, on a real hosted account, and in a real browser |
