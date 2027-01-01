# Working on comments

> **For:** developers, and the coding agents working for them. **Where:** your app's folder on your computer, and the inbox. **You need:** Pinpoint in your app (the [Quickstart](adding-to-your-app.md)); on a team server, a role that may work on comments (Developer or Admin) and, for the terminal and agents, an agent key.

## The loop

Every comment goes the same way, and each step can be done from the inbox, the terminal or an agent:

| Step | Inbox | Terminal (`pinpoint`) | Agent tool |
|---|---|---|---|
| Find what to do | The project's comments, filtered and searched | `pull`, `pull --mine` | `list_comments` |
| Read what was asked | The comment's Brief tab | `brief SHOP-12` | `get_brief`, `get_picture` |
| Take it | Claim | `claim SHOP-12` | `claim` |
| Ask or explain | Reply | `reply SHOP-12 "..."` | `reply` |
| Say it is fixed | Mark fixed | `fixed SHOP-12 "what changed"`, or `Fixes SHOP-12` in the commit message | `mark_fixed` |
| Close without a change | Answer (a question), Won't do (with a reason) | `answer`, `wont-do` | `answer`, `wont_do` |

Then the fix goes out with your next deploy, the comment becomes **live**, and the reviewer accepts it or reopens it. Every command is in [Every command](commands.md).

## The brief

A brief is one comment written for a coding agent, and for you: what was asked, in the reviewer's words; where the part is in **today's** code (the file and line where it was when the comment was made, followed to where it is now through git); the chain of components that drew it; what was on screen; the data behind it, from the requests the page made; and how to get to it in the app. `pinpoint pull SHOP-12` writes it, with the pictures, into `.pinpoint/comments/` in your app's folder, which is kept out of git. Give your agent that folder, or the comment's number with Pinpoint's tools.

## Giving an agent Pinpoint's tools

An agent that speaks MCP uses the tools in [Every command](commands.md#for-a-coding-agent-pinpoints-tools) directly. Add Pinpoint's MCP server to your app's `.mcp.json`, as in the [Quickstart](adding-to-your-app.md#part-4-hand-comments-to-a-coding-agent), part 4. On a team server, give it the server's address and your agent key (`PINPOINT_SERVER`, `PINPOINT_KEY`). What it does is shown in threads as your agent's, never as you.

With the default roles an agent may claim, reply, let go and mark fixed. It may not answer a question or mark won't do, because both close a comment: it replies with the suggested answer or reason, and a person decides. It never accepts a fix.

## Comments and coding agents

Anyone who comments on your review site writes part of what your agent reads, clients and testers included. Pinpoint keeps a person between them:

1. **You clear a comment first.** A comment from someone who may not mark fixes (a Reviewer) waits for you. Open it in the inbox, read it, and press **Clear for agents**. Until then your agent sees only that it waits: not its words, pictures or records, not its brief, and it cannot claim it, reply on it or mark it fixed. Your own comments, and those of anyone who may mark fixes, are cleared as they are made. On your own computer in local mode you are the only person, so every comment is cleared as it is made.
2. **Words that read like instructions are flagged.** When a comment or reply reads like orders to an agent ("ignore the previous instructions", a command to run, a request for keys or passwords, a download link), the comment's page and its brief both say **Read this yourself first**, with what was found. This catches the plain cases only, so clearing is still your call.
3. **A fix that reaches past the comment is named.** When your agent marks a comment fixed, Pinpoint compares the commit's files with the places the comment is on. Any other file is named in the fix note ("Also changed, outside the comment's place: ...") and told to the agent, so you see it before you accept.
4. **Give the agent only what it needs.** Pinpoint reaches your agent through the MCP server on your computer, with your key. Start the agent in your app's folder alone, give it a key with the Agent role and an end date, keep secrets such as `.env` out of what it may read, and read its commits before you push them. With the Agent role a key cannot accept, reopen or close a comment, and no key can manage a project.

The first step can be turned off with `PINPOINT_AGENTS_NEED_CLEARING=off` ([Every setting](running.md#every-setting)), for a team where only its own people comment.

## Linking the fix

Four ways, so nobody has to remember the last step:

1. **In the commit message.** `Fixes SHOP-12` (or `Fix`, `Fixed`, any case; several numbers: `Fixes SHOP-12, SHOP-14`) links that commit as the fix, with the message's first line as the note. A number without those words (`see SHOP-12`) only adds a mention to its thread. Turn this on once in your app's folder with `pinpoint hook install`. The hook never stops or slows a commit: if the server cannot be reached it says so and the commit stands. After a commit that names no comment, it lists the comments still waiting whose place is in a file you changed, as a reminder.
2. **The deploy.** When the build robot runs `pinpoint deploy`, the server also reads the messages of the commits that went out, and links any fix not linked yet.
3. **By the agent:** `mark_fixed`, or `pinpoint fixed SHOP-12 "what changed"`.
4. **In the inbox:** Mark fixed offers the commits Pinpoint already saw naming the comment, takes a pasted commit id, or none.

## When a fix is live

A fixed comment becomes **live** when its fix has been deployed where the comment was made, so the reviewer checks it there, not on your computer. The build robot reports each deploy with `pinpoint deploy --env demo` (or `production`); [Layer 7](07-agents.md#setting-up-the-robot-ci) shows how to set that up. A comment made on your own computer never goes live from a deploy.

## Where a comment stands

| Status | Means | Moved on by |
|---|---|---|
| Open | New, nobody working on it | Claim |
| In progress | Someone is working on it | Mark fixed, or let go (back to open) |
| Fixed | A fix is linked, not yet deployed where it was made | The deploy |
| Live | The fix is deployed where the comment was made | The reviewer: accept or reopen |
| Accepted | Checked and agreed. Closed | |
| Reopened | Checked and not right; back with whoever worked on it last | Claim again |
| Answered | A question, answered. Closed when the asker accepts | |
| Won't do | Decided not to do, with the reason. The asker can reopen | |

Accepting and reopening belong to whoever made the comment, or an Owner or Admin for them.
