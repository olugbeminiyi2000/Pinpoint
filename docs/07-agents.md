# Layer 7: agents

Last updated: 26 Dec 2026, M3 step 17 (review builds sent by the robot, D-115; whole-flow tests, D-147, D-148); before that M3 step 6. Design: [design.md](../design.md) sections 11, 12.4 and 14; decisions D-079 to D-089, D-113, D-114.

## 1. What it does

This layer lets a coding agent, or a developer at the terminal, work on review comments: find them, read each one as a brief, see the reviewer's pictures, claim one, ask the reviewer something, and say which commit fixed it. Everything they do goes back to the Pinpoint server, so the reviewer and the team see it in the comment's thread.

It has four parts:

- **The brief** (`packages/shared`, `formatBrief`): one comment written out as a task, in Markdown.
- **Today's lines** (`packages/line-map`): where each place in the code is now, since the comment was made.
- **The `pinpoint` command** (`packages/cli`): pulls comments into a folder of files, and sends actions back.
- **The MCP server** (`packages/mcp`, `pinpoint-mcp`): the same actions as tools an agent calls directly.

## 2. Why it exists

A comment on its own says "this card, change that". An agent needs more: which file and line, whether the code has moved since, what the screen looked like, what the page asked the server for, and how to get there. And when the agent is done, the reviewer needs to know, without reading the agent's chat.

## 3. Where it sits

- **In:** comments from the server (layer 5), the app's code and its git history on the developer's computer.
- **Out:** briefs and pictures for the agent; replies, claims and fixes back to the server; the `.pinpoint/comments/` folder in the app.

Both the command and the MCP server run on the developer's computer, beside the code, and call out to the server. Nothing on that computer can be reached from outside.

## 4. How it works, step by step

**Step 1: who is acting.** On a local server there are two: you, and the agent. A request that carries the header `X-Pinpoint-As: agent` is recorded under the person "Agent"; anything else under you. The command acts as you unless given `--agent`; the MCP server always acts as the agent.

On a team server (M3) the agent uses a key instead ([L-044](../learning-log.md#l-044-a-key-shown-once-kept-as-a-hash)). A person makes one on the project's Keys tab and puts the two lines it gives in the app's `.env`: `PINPOINT_SERVER` (the server's address) and `PINPOINT_KEY`. The command and the MCP server send the key as `Authorization: Bearer ppk_...`, and what the key does shows in threads as that person's agent ("Ada's agent"). The header is ignored there.

**On Windows PowerShell**, `npx` may be refused with "npx.ps1 cannot be loaded ... not digitally signed": Windows' script policy blocks npm's PowerShell script. Type `npx.cmd` instead (`npx.cmd pinpoint claim SHOP-1`), which runs the same command; nothing needs changing. In PowerShell, set the two settings with `$env:PINPOINT_SERVER="..."; $env:PINPOINT_KEY="..."`.

**Step 2: what each may do.** Before any change, the server asks one function whether this one may do it (`server/src/access/permissions.ts`, [L-036](../learning-log.md#l-036-who-may-do-what-decided-in-one-place)). You may do everything. The agent may reply, claim, let go and mark fixed; it may not answer a question or mark won't do, because both close a comment and a person decides. It is told to reply with its suggestion instead. From M3 it reads roles (step 2, D-102). A key has the role its person chose, never more than that person holds today and never one that manages people, roles, keys or settings ([L-045](../learning-log.md#l-045-a-keys-power-worked-out-fresh)).

**Step 3: what may happen next.** The status rules (`server/src/comment/status-rules.ts`) say which change is allowed from which status: claim from open or reopened; let go only by whoever claimed it; fixed only after a claim, with a whole commit id and a note. Each change locks the comment for a moment, so two agents claiming at once cannot both win ([L-018](../learning-log.md#l-018-transactions-and-locks-two-comments-at-the-same-moment)).

**Step 4: the brief.** `formatBrief` writes the comment as a task: what was asked, where it is in the code, what was on screen, the data behind it, how to get there, and the thread. While the comment still waits for a fix, it ends by telling the agent to write `Fixes SAMPLE-12` in its commit message, so the git hook marks it fixed (D-114). Everything a reviewer typed or the page showed is quoted or put in code marks, so it can never pass for the brief's own words ([L-031](../learning-log.md#l-031-text-from-outside-in-a-brief-keeping-it-from-passing-for-instructions)).

**Step 5: today's lines.** The comment says `src/app/page.tsx:13`, but the code may have moved. `line-map` reads git's list of changes since the comment's commit and counts the lines added or removed above it ([L-032](../learning-log.md#l-032-diffs-and-change-blocks-where-line-40-went)), then checks that the line still opens the right tag, looking up to 40 lines either way. The brief then says "(today: line 15)".

**Step 6: the comments folder.** `npx pinpoint pull` copies comments into `.pinpoint/comments/`: an `index.md` table, and per comment its brief, thread, JSON and pictures. Only comments changed since the last pull are fetched ([L-033](../learning-log.md#l-033-fetching-only-what-changed-a-mark-on-every-item)); every brief is made again, because the code moves even when a comment does not. The folder is kept out of git.

**Step 7: the MCP server.** An agent starts `pinpoint-mcp` in the app's folder and talks to it over its input and output ([L-035](../learning-log.md#l-035-an-mcp-server-tools-an-agent-can-call)). It offers nine tools: `list_comments`, `get_brief`, `get_picture`, `claim`, `unclaim`, `reply`, `mark_fixed`, `answer`, `wont_do`. A refusal from the server comes back as the tool's answer, so the agent can act on the reason.

**Step 8: the person sees it.** The saved comment page shows the status in words, who is working on it or which commit fixed it, and the whole thread, oldest first.

## 5. A worked example

A reviewer comments on the dashboard's line under its heading: "say which shop". It is saved as SAMPLE-251.

The agent, in the sample app's folder:

1. `list_comments` with status open: a table row `| SAMPLE-251 | change | open | Text: How the shop did in November 2026. | src/app/page.tsx:13 | say which shop. |`
2. `get_brief` SAMPLE-251: the brief, with "Used at: `src/app/page.tsx:13` (today: line 13)".
3. `get_picture` SAMPLE-251: the close-up, as an image it can look at.
4. `claim` SAMPLE-251: "SAMPLE-251 is yours: in progress."
5. It edits `src/app/page.tsx`, and the developer commits.
6. `mark_fixed` SAMPLE-251, note "The line now names the shop.": "SAMPLE-251 is fixed in f5081da."

The saved page now shows "Fixed", "Fixed in f5081da by Agent", and the claim and the fix in the thread. The same can be done by hand:

```
npx pinpoint pull --status open
npx pinpoint brief SAMPLE-251
npx pinpoint claim SAMPLE-251
npx pinpoint fixed SAMPLE-251 "The line now names the shop."
```

In PowerShell, type `npx.cmd` for `npx` (Windows blocks the unsigned `npx.ps1`).

**Or let the commit message do the last step** (12.4, D-113). Once, in the app's folder:

```
npx pinpoint hook install
```

From then on, a commit like this links the fix by itself, claiming the comment first if it was open:

```
git commit -m "Name the shop in the heading line" -m "Fixes SAMPLE-251"
```

The commit prints `Pinpoint at http://127.0.0.1:3475: SAMPLE-251 is fixed in f5081da.`, naming the server it spoke to. A number written without Fix, Fixes or Fixed (`see SAMPLE-251`) is only mentioned in the comment's thread. Only this project's numbers are read (`UTF-8` is not a comment), and one that does not exist is said to be missing, with nothing changed (D-118). On a team server, commit from a terminal where `PINPOINT_KEY` is set (in PowerShell: `$env:PINPOINT_KEY = "ppk_..."`), so the server knows whose fix it is. If the server cannot be reached, the commit still stands and one line says so. `npx pinpoint hook remove` takes the hook out again.

If a commit changes files that comments still waiting for a fix point to, and its message names none of them, the hook reminds you:

```
Pinpoint at http://127.0.0.1:3475: this commit changes files that 2 comments waiting for a fix point to:
  SAMPLE-251 "Sales by month", open, in src/components/sales-chart.tsx
  SAMPLE-260, in progress, in src/components/sales-chart.tsx
If it fixes one, add "Fixes SAMPLE-251" to its message with: git commit --amend
```

It only reminds; nothing changes until a message says `Fixes` (D-123).

When the app is deployed, CI runs `npx pinpoint deploy --env demo` (or `--env production`) with a CI key. Fixed comments made there whose fix went out become live, and `Fixes SAMPLE-251` in any commit that went out marks the comment fixed, whoever wrote the commit (12.3, D-118).

### Setting up the robot (CI)

"Demo" and "production" are **websites** where the app runs, not git branches (Pinpoint calls them environments). Which branch goes to which website is your team's choice, and it lives in your robot's settings, not in Pinpoint. A common setup:

| You push to | The robot puts the app on | Then it runs |
|---|---|---|
| `develop` | the demo website | `npx pinpoint deploy --env demo` |
| `main` | the production website | `npx pinpoint deploy --env production` |

Your branches may have other names, or production may be started by a button; Pinpoint never looks at branch names. It only needs the robot to say, with `--env`, which website it has just put the app on, and to run the command **after** the app is there, in the app's folder.

The robot needs three things:

1. **The server's address**, in `PINPOINT_SERVER` (or `--server`).
2. **A CI key**, in `PINPOINT_KEY`: made by an Admin in the inbox, on the project's Keys page, with the CI role. Keep it in the robot's secrets, never in the repository.
3. **The whole git history.** Robots usually download only the newest commit, and then Pinpoint cannot see which commits went out. In GitHub Actions, set `fetch-depth: 0`. If the history is cut short, the command says so: "this copy of the repository has only its newest commits, so fixes in older ones may be missed."

An example for GitHub Actions, deploying `develop` to demo:

```yaml
on:
  push:
    branches: [develop]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0          # the whole history (point 3)
      # ... your own steps that build the app and put it on the demo website ...
      - run: npx pinpoint upload-build   # only if this job also makes a review build (below)
        env:
          PINPOINT_SERVER: ${{ vars.PINPOINT_SERVER }}
          PINPOINT_KEY: ${{ secrets.PINPOINT_CI_KEY }}
      - run: npx pinpoint deploy --env demo
        env:
          PINPOINT_SERVER: ${{ vars.PINPOINT_SERVER }}
          PINPOINT_KEY: ${{ secrets.PINPOINT_CI_KEY }}
```

What it does: comments made on demo whose fix went out become live, and `Fixes SAMPLE-12` in any commit that went out marks that comment fixed. Every line it prints starts with "Pinpoint at" and the server's address. A comment made on someone's own computer (`local`) never goes live from a deploy.

**A review build** (made with `pinpoint-build next build`, [layer 1](01-build-plugin.md), step 9) puts short codes in the page, not file paths. So that comments made on it get their files and lines, the robot runs `npx pinpoint upload-build` in the app's folder after building it, with the same CI key. It sends only what the server does not have yet, and says how many comments already made on that build now have their places. A CI key may send builds and deploys, but it cannot read comments.

## 6. What exists today

| Part | Status |
|---|---|
| Replies, claim and let go, fixed with a commit, answer, won't do; each one in the thread | **Built and tested** (D-080) |
| Lists filtered by status, kind, page, file or folder, and "claimed by me" | **Built and tested** (D-080, D-086) |
| The brief, served by the server at `/api/comments/:number/brief` | **Built and tested** (D-081) |
| Today's lines from git, with the tag check | **Built and tested** (D-082) |
| `npx pinpoint`: pull, brief, claim, unclaim, reply, answer, fixed, wont-do | **Built and tested** (D-083, D-085) |
| What an agent may do, decided in one place | **Built and tested** (D-086): the default agent role; roles in M3 |
| `pinpoint-mcp` with nine tools | **Built and tested** (D-087) |
| The saved page shows status and thread | **Built and tested** (D-089) |
| The whole flow in a real browser: comment, then list, brief, picture, claim, reply and fix through the real MCP server, then the saved page | **Built and tested** (`e2e/tests/agent-flow.spec.ts`) |
| Keys for agents, "Ada's agent", roles | **Built and tested** (D-102, D-105): `PINPOINT_KEY` for the command and the MCP server |
| `Fixes SAMPLE-12` in a commit message: the commits route, mentions in the thread, `npx pinpoint hook install / remove` | **Built and tested** (D-113) |
| `npx pinpoint deploy --env demo` (or `production`): fixes in a deploy marked fixed, fixed comments made live, every line naming its server | **Built and tested** (D-118) |
| `npx pinpoint upload-build`: a review build's manifest sent by the robot | **Built and tested** (D-115) |
| The whole flow with keys in a real browser: a key made in the inbox and used by the real MCP server; a review build sent and a comment on it placed; one fix named in a commit and one marked by an agent, both made live by a deploy | **Built and tested** (`e2e/tests/key-flow.spec.ts`, D-147; `e2e/tests/review-and-deploy.spec.ts`, D-148) |
| Comments and coding agents: a comment cleared by a developer before an agent reads it, words that read like instructions flagged, a fix's files outside the comment named | **Built and tested** (D-220); [Comments and coding agents](for-developers.md#comments-and-coding-agents) |
| Safety rules for every agent: Working safely in every brief, `npx pinpoint agent-safety` for Claude Code's skill and permission rules, and the MCP server asking for it when it is missing | **Built and tested** (D-221); [Safety rules for your agent](for-developers.md#safety-rules-for-your-agent) |
| Search words in the list | The server searches (`q`, D-151); the command and the MCP tools do not pass a search yet, so an agent searches the pulled folder |

## 7. How it connects

- **To the server (layer 5):** the routes under `/api/comments` and `/api/projects/:key/comments`.
- **To the app's code:** git, run in the app's folder. A path that would lead outside that folder is never read.
- **To the agent:** files in `.pinpoint/comments/`, or MCP over stdio. The sample app has `.mcp.json`, so an agent started in `apps/sample` finds `pinpoint-mcp` by itself.

## 8. How to change or replace it

- **Another agent:** anything that speaks MCP can use `pinpoint-mcp`; anything that reads files can use the pulled folder.
- **A new action:** add its rule to `status-rules.ts`, its permission to `permissions.ts`, a route, then a command and a tool. The command and the tool reuse the same API client, so they stay alike.
- **Other wording:** the status words are kept once, in `shared/src/comment/status-words.ts`; the thread's words in `format-brief.ts`.

## 9. Ideas behind it

- [L-018](../learning-log.md#l-018-transactions-and-locks-two-comments-at-the-same-moment): transactions and locks
- [L-030](../learning-log.md#l-030-searching-inside-json-json-paths): searching inside JSON
- [L-031](../learning-log.md#l-031-text-from-outside-in-a-brief-keeping-it-from-passing-for-instructions): text from outside in a brief
- [L-032](../learning-log.md#l-032-diffs-and-change-blocks-where-line-40-went): diffs and change blocks
- [L-033](../learning-log.md#l-033-fetching-only-what-changed-a-mark-on-every-item): fetching only what changed
- [L-034](../learning-log.md#l-034-a-command-of-our-own-how-npx-pinpoint-finds-our-code): a command of our own
- [L-035](../learning-log.md#l-035-an-mcp-server-tools-an-agent-can-call): an MCP server
- [L-036](../learning-log.md#l-036-who-may-do-what-decided-in-one-place): who may do what
