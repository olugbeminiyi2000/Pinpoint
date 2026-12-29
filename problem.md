# The problem

Written 8 December 2026. This file says **why** the tool exists. The design is in [design.md](design.md).

## 1. The situation today

Our team builds a business web app for a client, with a frontend and a backend in two repositories. Every push to `develop` deploys a demo copy of the app.

Two people review that demo and decide what must change:

- **The project manager.**
- **The project owner.**

They look at the real screens: a card, a number, a label, a chart, a button. They see exactly what is wrong or what they want.

## 2. What goes wrong

Their feedback reaches the developers in one of three ways:

1. **A screenshot**, sometimes with a circle drawn on it, sent in a chat.
2. **A general comment**, such as "the Overview numbers look off" or "make this clearer".
3. **A meeting**, where the point is explained aloud and someone writes notes.

Each way loses the link between **what the reviewer saw** and **where it lives in the code**:

- A screenshot shows the pixels, not which page state, account, view, filters or app version produced them.
- A general comment does not say which element is meant. The developer, or the coding agent, has to guess.
- Meeting notes lose the exact wording and the exact spot.

Our developers increasingly work through coding agents (Claude Code). An agent is fast and precise **when it is told exactly where to look**. When it has to guess, it edits the wrong card, the wrong file, or the wrong wording, and a person has to catch it in the next look-over. The precision the agent could give is wasted.

## 3. Why the obvious fixes are not enough

- **The browser's own inspector** can point at any element, but it is a developer tool. Reviewers should not need to know what an HTML tag is, and the inspector cannot save or send a comment.
- **Existing website-feedback tools** (Marker.io, BugHerd, Userback, Vercel's preview comments and similar) let people pin a comment on a live page. They are built for a human reader: a pin, a screenshot, some browser details. None of them tells a coding agent *which source file and line* drew the element, *which backend request* fed the number, or *which version of the app* was on screen. In a production build that information is gone unless something saves it at build time.
- **Writing better tickets** puts the burden on the reviewer, who is the person with the least time and the least code knowledge.

## 4. What good looks like

A reviewer, on the deployed app or on a local copy:

1. Turns on comment mode.
2. Points at the thing they mean. It is outlined and named in plain words ("Card: Monthly turnover").
3. Types what they want, in their own words.
4. Moves on. It takes seconds.

Behind the scenes the comment carries everything needed to act on it without a follow-up question: the exact page and its state, the element, a screenshot, the app version, the source file and line, the backend requests behind it, and who asked.

A developer's coding agent then:

1. Pulls the open comments for a page, a file or a person.
2. Gets a clear brief for each one: what was asked, where it is in the code today, what was on screen.
3. Makes the change, and marks the comment "fixed in commit X".

The reviewer then:

1. Is told the fix is live on the demo.
2. Clicks once to land on the exact spot, with the element highlighted.
3. Accepts it, or reopens it with a reply.

A person stays in charge at every step. The agent never closes a comment on its own.

## 5. Who it is for

| Person | What they need from the tool |
|---|---|
| Reviewer (the user in the beta; the project manager and the project owner if the team adopts it; never clients in the beta) | Comment on exactly what they see, no technical words, no training. Check fixes in one click. |
| Developer (the user, and the team's other developers) | A list of precise, searchable comments. Jump to any comment's spot. Know what is done and what is waiting. |
| Coding agent | A structured brief with code location, screen state and data, through a standard interface (MCP). |
| Admin (the user) | Decide who may comment, on which copy of the app, and keep it protected. |

## 6. How we will know it works

- A reviewer can leave a pinned comment on the deployed demo in under 30 seconds, without help.
- At least 9 out of 10 comments point the agent to the right file on the first try.
- A comment made on an older version still finds its element on a newer one in most cases, and says clearly when it cannot.
- No back-and-forth "which one did you mean?" messages for pinned comments.
- The app behaves exactly the same for normal users, and keeps working if the tool is down.

## 7. Limits we accept

- **It is the user's personal tool, in beta.** Built and tested locally, tuned on a private copy of the team's app, then hosted on the user's own site at the user's cost. The team is only asked to adopt it later, if ever.

- **One real app first.** It is tuned on our own app (Next.js and React) before it works for any website.
- **Production is the main case.** Local development is supported, but the hard and valuable part is the deployed app.
- **It must be protected.** Only invited people can comment. Normal app users never load it.
- **It must not slow or break the app.** If the tool fails, the app carries on as if it were not there.
- **Client data stays private.** Screenshots can contain client figures, so they are stored privately. The public portfolio demo uses its own sample app and made-up data.

## 8. Why it is also a portfolio piece

It solves a real problem on a real team, it sits where design review meets AI-assisted coding, and it involves real engineering: build-time code transforms, reading React's internal tree, finding elements again after the code changes, search, and an MCP server for agents.
