# How Pinpoint works

These pages explain Pinpoint one layer at a time, in the order work flows through it. They are for anyone who wants to understand the tool, use it on their own app, improve it, or swap a part for their own.

Use [the one-script installation](standalone.md) to review any website. Self-host Pinpoint, register the application, add its generated snippet and press **Start Review**. The build-plugin layers below are optional and add source file and line information.

Each page is written or updated at the end of the spike or milestone that built that layer, so the pages grow with the tool. A page says plainly what exists today and what is still planned.

To put Pinpoint in your own Next.js app and make your first comment, start with [adding-to-your-app.md](adding-to-your-app.md): every step, in order, with the folder each runs in.

To run a Pinpoint server of your own, on your own computer or on hosted services, see [running.md](running.md).

What each of the five spikes found, in plain words, is in [spikes.md](spikes.md).

For general ideas these pages rely on (what a fingerprint is, what Babel does), see the learning cards in [../learning-log.md](../learning-log.md). The full design and every decision are in [../design.md](../design.md) and [../design-changes.md](../design-changes.md).

## The layers

```
 your app's source code
        |
  [1] build plugin ........ stamps a short id on every element while the app is built
        |                    and writes down where each id came from
        v
  [2] manifest ............ the private list: id -> file, line, component
        |
  [3] loader .............. a tiny script in the app; wakes only for reviewers
        |
  [4] widget .............. pick an element, write a comment, see pins
        |
  [5] server .............. stores comments, pictures and manifests; answers everyone
        |
  [6] storage ............. the database and picture store behind the server
        |
  [7] agents (MCP) ........ coding agents read comments as briefs and report fixes
```

Which side each layer is on ([the two sides](running.md#the-two-sides)): the build plugin (1) and the loader (3) are installed in your app. The manifest (2) is made when your app is built and kept on the server. The widget (4) runs in your app's page, but is fetched from the server. The server (5) and its storage (6) are Pinpoint's other side. The agents' tools (7) run on each developer's computer.

| # | Layer | Page | Status |
|---|---|---|---|
| 1 | Build plugin | [01-build-plugin.md](01-build-plugin.md) | Built and tested (M1) |
| 2 | Manifest | [02-manifest.md](02-manifest.md) | Built and tested (M1); a build's manifest read by the server (M3) |
| 3 | Loader | [03-loader.md](03-loader.md) | Built and tested (M1); waking after a sign-in (M3) |
| 4 | Widget | [04-widget.md](04-widget.md) | Picking, the form, pictures and sending (M1); signing in (M3); pins and threads (M4); freezing a page (M5); all built and tested |
| 5 | Server | [05-server.md](05-server.md) | Comments, numbers, pictures and code locations (M1); team mode, sign-in, the inbox, roles, keys, manifests and deploys (M3); all built and tested |
| 6 | Storage | [06-storage.md](06-storage.md) | Six databases and pictures in a folder or any S3 bucket, built and tested (M3 steps 11 to 14); run on real hosted accounts (step 15) |
| 7 | Agents (MCP) | [07-agents.md](07-agents.md) | Built and tested (M2): the brief, today's lines, the `pinpoint` command, the MCP server, and status and thread on the saved page; keys, roles and commits that fix (M3); one comment by its number (M5) |

## The shape of every page

1. **What it does**, in plain words.
2. **Why it exists**: what would go wrong without it.
3. **Where it sits**: what comes in, what goes out.
4. **How it works**, step by step, one idea per step.
5. **A worked example**: real input, real output.
6. **What exists today**, and what is still planned.
7. **How it connects** to the layers before and after it.
8. **How to change or replace it**: settings, and what a replacement must keep the same.
9. **Ideas behind it**: links to the learning cards.

Examples use made-up code or the sample app, never a real client's app.
