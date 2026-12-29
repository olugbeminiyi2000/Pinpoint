# Try it on the sample shop

> **Runs on:** your computer. **Reached by:** only you. **You need:** Node.js 20.12 or later, Git, and ports 3475 and 3461 free. No app of your own, no Docker, no account.

Pinpoint's folder holds a sample app, a made-up shop called Fernleaf Goods, already set up for Pinpoint. This is the quickest way to see the whole loop: comment on a page, read it in the inbox, hand it to an agent. You start both of Pinpoint's sides ([the two sides](running.md#the-two-sides)): its server in step 3, and the shop, which has Pinpoint's other side already in it, in step 4. To do the same on your own app, follow the [Quickstart](adding-to-your-app.md) next.

**1. Get Pinpoint and install what it uses.**

```
git clone https://github.com/olugbeminiyi2000/Pinpoint.git pinpoint
cd pinpoint
npm install
```

**2. Build the widget**, the part the shop's pages load when Pinpoint is on. In `pinpoint`:

```
npm run build -w @pinpointjs/widget
```

**3. Start Pinpoint's server**, which keeps the comments and serves the inbox. In `pinpoint`, keeping comments in a SQLite file so nothing else is needed. In PowerShell:

```
$env:PINPOINT_DATABASE_URL="sqlite:.data/pinpoint.db"
npm run server
```

On macOS and Linux:

```
PINPOINT_DATABASE_URL=sqlite:.data/pinpoint.db npm run server
```

It ends with `Pinpoint server: http://localhost:3475 (local mode, this machine only).` Run from the source code, the server makes the sample shop's project by itself: its key is `sample`, so comments are numbered `SAMPLE-1`, `SAMPLE-2`, and so on. Leave this terminal open.

**4. Start the shop with Pinpoint's side in it.** In a second terminal, in `pinpoint/apps/sample`:

```
npm run dev:pinpoint
```

The first start builds Pinpoint's parts the shop uses, then the shop runs at `http://localhost:3461`.

**5. Comment.** Open `http://localhost:3461/?pp=1`. A blue round button appears in the bottom right corner. Press it: comment mode is on. Move over the page; the part under the pointer is outlined. Click a part to choose it, right-click to choose what the comment is (Change, Bug, Question or Note), write it and press **Send**. Pinpoint says `Sent as SAMPLE-1`.

**6. Read it.** Open `http://localhost:3475/inbox/` and the project **Fernleaf Goods (sample app)**: the comment is there. Click it: it opens with the whole screen, the close-up and the page, and its **Code** tab shows the file and line of the part you chose.

**7. Hand it to an agent.** In a third terminal, in `pinpoint/apps/sample`:

```
node ../../packages/cli/bin/pinpoint.mjs pull SAMPLE-1
```

copies the comment into `.pinpoint/comments/`, with its pictures and its brief: what was asked, where it is in the code today, and how to see it. Point your coding agent at the brief, or give it Pinpoint's tools ([Quickstart](adding-to-your-app.md#part-4-hand-comments-to-a-coding-agent), part 4).

**Next:** put Pinpoint in your own app with the [Quickstart](adding-to-your-app.md), or try what a team gets, with sign-in and roles, in [A team server on your computer](team-on-your-computer.md).
