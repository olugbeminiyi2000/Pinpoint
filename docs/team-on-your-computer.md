# A team server on your computer

> **Runs on:** your computer. **Reached by:** only you, as several people in different browser windows. **You need:** the sample shop working, from [Try it on the sample shop](try-the-sample.md).

A team server is what a team runs on the internet: people sign in, each with a role, and agents and the build robot use keys. Before putting one online, you can run one beside your local Pinpoint and try all of it on one computer. Nothing here needs an account anywhere. Only the server's side changes ([the two sides](running.md#the-two-sides)): the shop keeps its side of Pinpoint as it is, and is told the new server's address in step 4.

**1. Start a team server** in a new terminal, in `pinpoint`, leaving the local one running. It takes another port and a database of its own. In PowerShell:

```
$env:PINPOINT_MODE="team"
$env:PINPOINT_PORT="3476"
$env:PINPOINT_PUBLIC_URL="http://localhost:3476"
$env:PINPOINT_DATABASE_URL="sqlite:.data/team-try.db"
npm run server
```

On macOS and Linux:

```
PINPOINT_MODE=team PINPOINT_PORT=3476 PINPOINT_PUBLIC_URL=http://localhost:3476 PINPOINT_DATABASE_URL=sqlite:.data/team-try.db npm run server
```

Its first start prints a one-time **setup code**.

**2. Become the first Owner.** Open `http://localhost:3476/inbox/setup`, enter the setup code, your name, email and a password.

**3. Invite a second person.** In the inbox, press **Manage** on the project, open **People** and press **Invite someone**. Choose **Developer** under **Joins as**, press **Make the link** and copy it. Open the link in a private window and join as the second person, with a name, an email and a password of their own. Each role can do different things:

| Can | Reviewer | Developer | Admin |
|---|---|---|---|
| Comment, reply | Yes | Yes | Yes |
| Claim, mark fixed, link a commit | No | Yes | Yes |
| Accept or reopen a fix | Their own comments | Their own comments | Yes |
| Won't do, with a reason | No | Yes | Yes |
| Invite people, make keys | No | No | Yes |

The full table, with what keys may do, is in [design.md](../design.md) section 11.1.

**4. Point the shop at the team server.** Stop the shop (Ctrl+C in its terminal) and start it again with the team server's address. In PowerShell, in `pinpoint/apps/sample`:

```
$env:NEXT_PUBLIC_PINPOINT_SERVER="http://localhost:3476"
npm run dev:pinpoint
```

On macOS and Linux:

```
NEXT_PUBLIC_PINPOINT_SERVER=http://localhost:3476 npm run dev:pinpoint
```

Your own app finds its server the same way: the `server` address in its `instrumentation-client.ts` ([Quickstart](adding-to-your-app.md), step 7).

**5. Sign in and comment.** Open `http://localhost:3461/?pp=1`, press **Sign in**, sign in in the window that opens, and send a comment: it is made under your name. In the private window, sign in as the second person and see it from their side: pass comments on, tag each other with `@`, claim and mark fixed.

**6. Give an agent a key.** On a team server the `pinpoint` command needs a key. In the inbox, press **Manage** on the project, open **Keys**, press **Make a key**, give it a name and press **Make the key**. Copy the key now: it is shown only once. Then, in `pinpoint/apps/sample`, give it and the server's address. In PowerShell:

```
$env:PINPOINT_KEY="<the key>"
node ../../packages/cli/bin/pinpoint.mjs pull --server http://localhost:3476
```

On macOS and Linux:

```
PINPOINT_KEY="<the key>" node ../../packages/cli/bin/pinpoint.mjs pull --server http://localhost:3476
```

What the agent does then shows in threads as your agent's.

**7. Go back to local.** Stop the team server and the shop. Start the shop again without the setting (`Remove-Item Env:NEXT_PUBLIC_PINPOINT_SERVER` in PowerShell, or open a new terminal) and it talks to your local Pinpoint again. The team server's comments stay in `packages/server/.data/team-try.db` for next time.

**Next:** the same server, reached by your team over the internet, is [For a team, on the internet](for-a-team.md).
