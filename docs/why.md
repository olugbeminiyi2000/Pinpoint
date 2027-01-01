# Why Pinpoint

## The problem

A team builds a web app. Every change goes out to a demo copy, and people who are not developers, such as the project manager and the app's owner, look at it and decide what must change. They see exactly what is wrong: this card, this number, this label.

Their feedback reaches the developers as a screenshot in a chat, a general remark ("the numbers look off"), or notes from a meeting. Each loses the link between **what the reviewer saw** and **where it lives in the code**: which element, on which page, in which state, on which version of the app.

Whether a developer makes the change by hand or with a coding agent, the work is fast and precise when they are told exactly where to look. When they have to guess, the wrong card, file or words get changed, and someone catches it at the next look-over.

## What Pinpoint does

1. **The reviewer comments on the app itself.** They turn on comment mode, point at the part they mean (it is outlined and named in plain words), and type what they want. It takes seconds and needs no technical words.
2. **The comment carries everything.** The page and its state, the part chosen, pictures of it, the app's version, the source file and line that drew it, the requests behind it, and who asked.
3. **The developer they tag gets a brief.** What was asked, where it is in today's code, and what was on screen. They make the change by hand, or pass the brief to a coding agent, and mark the comment fixed.
4. **The reviewer checks the fix.** They are told when it is live, open the exact spot with one click, and accept it or reopen it with a reply.

Two sides make this work ([the two sides](running.md#the-two-sides)). A small part goes **inside your app**: it marks where each part of the page comes from when the app is built, and shows the comment button to reviewers who turn Pinpoint on. **Pinpoint's server** runs beside your app: it keeps the comments and their pictures, and serves the inbox where the team reads them.

A person stays in charge at every step: with the default roles, an agent never accepts a fix or closes a comment.

## Why not something else

- **The browser's own inspector** points at any element, but it is a developer's tool. A reviewer should not need to know what an HTML tag is, and it cannot save or send a comment.
- **Website feedback tools** pin a comment on a live page for a person to read: a pin, a picture, the browser's details. They do not say which source file and line drew the part, and on a deployed app nothing knows that unless it was written down when the app was built.
- **A coding agent with a browser** helps the developer look at a page, but the reviewer is not the one running it. And a deployed app no longer says which file drew each part, so the agent searches the code for the words it sees: right when they are unique, a guess for a card repeated on the page, a number that comes from data, or a label used in five places. Nor does a browser session keep the comment, its thread, its status or the news that the fix is live.
- **Better-written tickets** put the work on the reviewer, the person with the least time and the least knowledge of the code.

Pinpoint's answer is its build plugin: when the app is built, it writes down where every part comes from, and keeps that list on Pinpoint's server, away from the app's visitors. That is how a comment made on the deployed app can name a file and a line. [How it works](README.md) explains each part.

## Where it shines, and where you may not need it

It shines for **a team** whose **reviewers are not developers**, reviewing **a deployed app**, with developers who **work through coding agents**.

You may not need it when:

- **You work alone, on your own computer, on your own app.** You are the reviewer and the developer; your own eyes, or an agent with a browser, may be enough.
- **Your app is not a Next.js 16 app.** Pinpoint's build plugin works through Next's own bundler, Turbopack; other frameworks are not supported yet.
- **You cannot run a build step or a small server.** Pinpoint needs both; free plans of hosted services are enough ([Hosted services](running.md#on-hosted-services)).

## How it was tried

Pinpoint was built for a real team's app, then used on a private copy of it to tune how parts are chosen, found again and described. In that trial a fresh coding agent session, given only one comment's number, went straight to the line the brief named and made the change in about five minutes (T-23 in [the tuning list](m5-tuning.md)).

## Who made it

Pinpoint was designed and built by its author together with Claude, Anthropic's AI model, working in Claude Code: the design, the code, the tests and these docs. Pinpoint is an independent project, not made, endorsed or supported by Anthropic.
