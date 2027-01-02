# The inbox

> **For:** everyone on a project; its settings, people and keys for Owners and Admins. **Where:** the Pinpoint server's own address, at `/inbox/`, such as `http://localhost:3475/inbox/` on your computer. **You need:** a running server; on a team server, an account.

The inbox is Pinpoint's own web app, served by the server. It holds every project and every comment, and it is where people, keys and limits are set.

## The projects

The first page lists your projects, with what waits on you in each and the newest comments waiting. **Add a project** asks for its name, its key (short and lowercase, such as `shop`: it starts every comment's number and cannot change later) and the addresses the app runs at. Pinpoint works only on those addresses.

Press **Start Review** to open the first registered address in a new tab. You can comment there under your Pinpoint account. **End Review** closes the widget and reloads the site. See [the reviewer guide](for-reviewers.md).

## A project's comments

**Open comments** shows every comment of the project:

- **List or Board.** The list is paged; the board shows the same comments in four columns: waiting, being worked on, fixed and not yet checked, done.
- **Filters**: status, kind, page, who made it, who works on it, where it was made (your computer, demo, production), file or folder, and date. The page filter lists every page with comments and its count, to work through one page at a time.
- **Search** finds words in titles, comments and replies, as you type, with small typos forgiven. Typed filters work too: `status:open`, `file:src/checkout`, `by:alex`, `page:/products`, `#42`.
- **For you** shows what waits on you: comments passed on to you or tagging you, comments reopened for you, and your own comments waiting for your check.
- The filters, the search and the chosen comment stay in the page's address, so a link to it opens the same view.

Choosing a comment shows it whole: its pictures, the thread, the brief (with **Copy**, for an agent's chat), where it is in the code, the requests and steps behind it, and a button for each thing you may do now, each with a key. **Open in app** opens the app on that exact part.

On a team server, a comment can be **passed on** to someone else with a note (key P), and anyone on it can add **links and images**, such as a design frame or a picture of how it should look.

## Settings

A project's **Settings** has three parts:

- **General**: its name and the addresses the app runs at.
- **Limits**: how many comments a person may leave a day, how long one may be, how much space pictures may take, and how many times a comment may be passed on.
- **Code for the app** gives you the [one-script installation](standalone.md) for this project and the [optional Next.js source integration](adding-to-your-app.md).

## People and keys (team server)

- **People**: make an invitation for a role (Reviewer, Developer or Admin), copy its link and send it by chat: Pinpoint sends no email. The link works once, for 7 days; the person opens it and picks their name and password. What each role may do is in [A team server on your computer](team-on-your-computer.md). Removing a person also turns off their keys.
- **Keys**, on each project: an **agent key** belongs to one person, so their agent acts under their name ("Ada's agent"); a **CI key** is for the build robot, and may only send review builds and report deploys. A key works on one project. Keep keys in secret settings, never in the repository.

The first Owner is made once, with the setup code the server prints at its first start. An Owner who has lost their password gets a new one from the server's computer: `pinpoint-server reset-password` ([Every command](commands.md#on-the-servers-computer-pinpoint-server)).
