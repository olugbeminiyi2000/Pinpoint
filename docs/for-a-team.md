# For a team, on the internet

> **Runs on:** a hosting service, reached at an HTTPS address. **Reached by:** everyone you invite, from anywhere. **You need:** a database and a picture store online ([Hosted services](running.md#on-hosted-services)), and a review site of your app.

This is where Pinpoint does what it was made for: reviewers comment on the deployed app, developers and their agents work from anywhere, and the reviewer is told when a fix is live.

**A step-by-step guide is coming.** It is written after Pinpoint's own first deployment, on Google Cloud Run with Neon, so that every step in it has been done for real. Until then, this page says what a team setup is made of and where each part is explained today.

## What a team setup is made of

A team setup is Pinpoint's two sides ([the two sides](running.md#the-two-sides)) put online: the server on a hosting service, and your app's side in a review build of your app, told the server's HTTPS address. Around them: the server's database and picture store, the build robot, the people and their agents.

| Part | What it is | Where it is explained today |
|---|---|---|
| **Pinpoint's server** | The Docker image on a hosting service, in team mode, at an HTTPS address | [A hosting service for the server](running.md#3-a-hosting-service-for-the-server) (expected to work; none run for real yet) |
| **Its database and picture store** | Hosted services, on free plans | [Hosted services](running.md#on-hosted-services): what each service needs, with Neon, TiDB Cloud, MongoDB Atlas and Neon Object Storage run on real accounts |
| **Your app's review site** | A review build of your app (`pinpoint-build next build`), put where reviewers open it. Its list of where each part comes from goes to Pinpoint's server, never to the site's visitors | [Layer 1](01-build-plugin.md#4-how-it-works-step-by-step), step 9 |
| **The build robot (CI)** | After each deploy it sends the review build's list (`pinpoint upload-build`) and says what went out (`pinpoint deploy --env demo`), with a CI key | [Layer 7](07-agents.md#setting-up-the-robot-ci), with an example for GitHub Actions |
| **People** | The first Owner, then everyone invited from the inbox, each with a role | [A team server on your computer](team-on-your-computer.md) tries all of it on one computer |
| **Agents** | Each developer's agent, with an agent key of its own | [Working on comments](for-developers.md) |

## Try it first on your computer

Everything above except the hosting runs on one computer: [A team server on your computer](team-on-your-computer.md). Doing that first means the only new thing online is where the server runs.
