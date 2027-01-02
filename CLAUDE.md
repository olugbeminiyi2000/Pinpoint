# CLAUDE.md: Pinpoint (working name)

A tool that lets reviewers pin comments on exact elements of a running web app, locally or deployed. Each comment carries what a coding agent needs to act on it precisely: the source file and line, the screen state, the data behind it and the app version. Built first for one real Next.js app ("the real app": a client's app the user works on, never named here), later for any React app. It is also the user's portfolio project.

## Read first, in this order

1. [problem.md](problem.md): why it exists.
2. [design.md](design.md): the design as it is now. Section numbers are referred to everywhere.
3. [design-changes.md](design-changes.md): every decision and why.
4. [learning-log.md](learning-log.md): the user's learning cards, and their questions waiting for answers.

At the start of each session, check "My questions" in learning-log.md and answer any new ones inside the right card.

## The three living documents

- **design.md is always current.** If the code is going to differ from it, first add an entry to design-changes.md (next number, never edit old entries), then update design.md, then write the code. Spike results are entries too.
- **design-changes.md is append-only.** A reversed decision gets a new entry naming the old one.
- **learning-log.md grows with the code.** The rules are in that file. In short:
  - When code uses an idea the user has not met, add a card the same day: ground-up, one idea per step, starting from something already known (the browser, React, the sample app), pointing to the exact file. Add it to the index.
  - **Never pause building to teach.** Building stops only for decisions that belong to the user. Then explain just what is needed to decide, in the chat.
  - At the end of each milestone, make sure every card of that milestone is in the docs page, and tell the user which ones are new. No quiz (D-075): the user reads them there and comes back with any question. Answer it in the card, and fix any card that misled.
- **docs/ explains the tool layer by layer** (D-021). At the end of every spike and milestone, write or update the page of each layer it built, following the page shape in [docs/README.md](docs/README.md): what it does, why it exists, a worked example, how it connects to the layers before and after, how to change or replace it, and the learning cards behind it. Written for the user and for outside developers who want to use, improve or rewire the tool. Examples use the sample app or made-up code, never screens of the real app, code or figures.
- **Markdown first, then the web page** (D-022). After any docs change, run `npm run docs` to regenerate `docs/site/index.html` and republish it as the user's private docs page. The markdown is always the source; never edit the generated page by hand.
- **Explanations of the code are Rapid Docs notes, not comments** (D-224). Write no explanatory comments in code; attach a note to the exact part with the rapid-docs MCP server (`document_selection`), every part of every file, the import lines included, until `check_file` reports nothing; in plain words: what the part is for, how it connects, why it is this way. Keep only lines tools read (`eslint-disable`, `@ts-expect-error`). When a part changes, update its note (`check_file` shows drift).
- The difference: a learning card explains a **general idea** (what a fingerprint is); a layer page explains **how Pinpoint itself works** and links to the cards.

## Build order

The five spikes first (stamping, component chain, server components, pictures, style isolation; all done by 12 Dec 2026), then milestones M1 to M6 (design.md section 21). Do not start a milestone before the one before it is done. A milestone is done when:

1. all its tests pass,
2. design.md matches what was built,
3. design-changes.md records every change made along the way,
4. the learning log has a card for each new idea,
5. docs/ has an up-to-date page for each layer it built or changed,
6. its cards are in the docs page and the user has been told which ones are new (D-075).

Spikes end with points 2, 3, 4 and 5.

## Fixed rules from the design (section 17)

1. The host app must behave the same if Pinpoint is down, blocked or broken.
2. Normal users of the host app pay almost nothing: the loader checks two things and stops.
3. No source paths in production pages. Manifests stay on the server.
4. Pictures are private: signed addresses that expire.
5. No request or response bodies recorded in v1.
6. Replays never change data.
7. Agents never accept, reopen or close comments.
8. Secrets are stored hashed.
9. No client data from the real app in this repo, its tests, fixtures or the public demo. Use the sample app's made-up data.

## Working with the real app's repositories

- **Never edit the real app's frontend or backend repositories from this project.** They are team repositories beside this folder, and the user runs their own dev server from the frontend.
- Spikes against the real app run in a **separate scratch clone**: `git clone --no-hardlinks <the frontend's folder> <scratchpad>/real-app-spike`, then `npm ci` there. Never link or share `node_modules` between folders: a linked worktree's removal once deleted half of the frontend's `node_modules`. Delete the clone when done, and confirm the frontend still starts.
- **Never start, stop or restart the user's own dev server** (the frontend, on port 3000). Use other ports for anything started here.
- Pinpoint is the user's personal beta tool. On the real app it is used only in a private scratch copy (design.md 16.1 stage 2). The changes in 16.2 go into the team repo only if the team agrees later (stage 4) and the user says so.
- Hosting is on the user's own server and site, paid by the user. Keep the server cheap to run: one small machine, one Docker image, Postgres.

## Code

- TypeScript everywhere, npm workspaces, the layout in design.md section 19.
- One kind of thing per file. Tests in `__tests__` beside the code.
- Shared types and zod schemas live in `packages/shared` and are used by both ends. Never copy a type by hand.
- Every feature has tests at the right level (design.md section 20) before it is called done. Tests never reach a real outside service.
- Node is at `/c/Program Files/nodejs` in Git Bash: `PATH="/c/Program Files/nodejs:$PATH"`.
- Do not add Prettier or another formatter unless it is recorded as a decision in design-changes.md first.
- Every inbox page that shows something people can change stays up to date without a reload (D-104): a change made here shows at once, and one made elsewhere (another window, another person) shows when the window is come back to and every 30 s while it is looked at (`useRead`, or `useFreshen` for a page reading on its own). A form being changed is never read again underneath the person.

## Writing

- Plain English, in the product and in replies. One word per idea, using the word list in design.md section 1. Define a new term the first time it appears.
- No emoji or decorative icons, in the product or in replies.
- Manual test checklists for the user are a table: `# | Action | Expected result`.
- On screen: plain names, never tag or class names, for reviewers. Everything a reviewer reads is in everyday words for any kind of user, never engineer words such as element, picking, outline or select (D-068). Technical terms belong in the developer docs only.
- Every tooltip in anything Pinpoint draws (the widget, saved pages, the inbox, the docs site) is Pinpoint's own card, never the browser's `title` box (D-067). In the widget use `useHint` from `ui/hint.tsx`; lint refuses `title` on its tags.

## Git

- **Never put Claude attribution in commits or pull requests.** No "Co-Authored-By: Claude", no "Generated with Claude Code".
- Commit only when the user asks. **The user pushes.**
- Stage named files only. Never `git add .` or `git add -A`.
- Before a commit: lint, typecheck, and the tests for what changed. All tests before a milestone is called done.
- This folder became a git repository on 8 Dec 2026 (branch `main`). Nothing is committed until the user asks.

## Privacy

- Never send the user's name, email or project details to outside services.
- The public portfolio demo and README use only the sample app and made-up data, never screens or figures of the real app, unless the user and the project owner agree.
