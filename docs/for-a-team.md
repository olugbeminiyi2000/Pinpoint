# For a team, on the internet

> **Runs on:** a hosting service, reached at an HTTPS address. **Reached by:** everyone you invite, from anywhere. **You need:** your app with Pinpoint's side in it ([Quickstart](adding-to-your-app.md), steps 5 to 9), and accounts with the services you choose in step 1.

This is where Pinpoint does what it was made for: reviewers comment on the deployed app, developers and their agents work from anywhere, and the reviewer is told when a fix is live.

Last updated: 31 Dec 2026 (D-211). This guide was followed for real to put Pinpoint's own live demo online: the server on Google Cloud Run, its comments on Neon and its pictures on Neon Object Storage (D-210). That deployment is the worked example in each step. Any of the other databases, picture stores and hosts Pinpoint supports goes the same way: the steps are the same, and only the values of the settings change.

## What a team setup is made of

A team setup is Pinpoint's two sides ([the two sides](running.md#the-two-sides)) put online:

| Part | What it is | Step |
|---|---|---|
| **A database and a picture store** | Hosted services, often on free plans. Only the server reaches them | 1, 2 |
| **Pinpoint's server** | Pinpoint's Docker image on a hosting service, in team mode, at an HTTPS address. It keeps the comments and serves the inbox | 3, 4 |
| **Your app's review site** | A review build of your app (`pinpoint-build next build`), deployed where reviewers open it, told the server's address | 5 |
| **The build robot (CI)** | After each build it sends the server the list of where each part of the page comes from, with a CI key | 6 |
| **People and their agents** | The first Owner, then everyone invited, each with a role; each developer's agent with a key of its own | 4, 7, 8 |

Everything except the hosting can be tried on one computer first: [A team server on your computer](team-on-your-computer.md). Doing that first means the only new thing online is where the server runs.

## 1. Choose three services

Pinpoint reaches its database and picture store by their addresses, so the three need not come from the same company. Choose each against what Pinpoint needs:

| You need | What it must offer | The list to choose from |
|---|---|---|
| **A database** | PostgreSQL, MySQL, TiDB, SQL Server or MongoDB; an empty database of Pinpoint's own; room for 10 connections (20 on MongoDB); the direct address, not a pooler that shares connections query by query; an encrypted connection | [A database](running.md#1-a-database), each service labelled by how sure it is |
| **A picture store** | A bucket on any storage that speaks S3, with a key that may read, write and delete in that bucket | [A picture store](running.md#2-a-picture-store) |
| **A host for the server** | Runs a Docker image; gives an HTTPS address; keeps settings secret; can be held to one copy of the server | [A hosting service for the server](running.md#3-a-hosting-service-for-the-server) |

Two choices that work on your computer do not suit most hosts: **a SQLite file** and **a picture folder**. Container services such as Cloud Run start each copy on a fresh disk, so both would be lost. They suit only a server with a disk that lasts.

**The worked example:** Neon for the database (PostgreSQL) and for the pictures (Neon Object Storage), both free with no card; Google Cloud Run for the server.

## 2. Make the database and the bucket

Follow your service's page, keeping each value in a password manager:

- Neon: [Your comments on Neon](hosted/neon.md), sections 1 to 3. Give the database a name of its own, such as `pinpoint_team`.
- TiDB Cloud: [Your comments on TiDB Cloud](hosted/tidb.md), MongoDB Atlas: [Your comments on MongoDB Atlas](hosted/atlas.md), up to starting the server.
- Neon Object Storage: [Your pictures on Neon Object Storage](hosted/neon-storage.md), sections 1 and 2.
- Any other service: the rows in [A database](running.md#1-a-database) and [A picture store](running.md#2-a-picture-store) say what to write.

You end with six values. Three are passwords and go only into the host's secret settings (step 3); the other three only say where the bucket is:

| Value | A password? | Becomes the setting |
|---|---|---|
| The database's address | Yes | `PINPOINT_DATABASE_URL` |
| The bucket key's id | Yes | `AWS_ACCESS_KEY_ID` |
| The bucket key's secret | Yes | `AWS_SECRET_ACCESS_KEY` |
| The bucket's name | No | `PINPOINT_PICTURE_BUCKET`, written `s3://<name>` |
| The storage's endpoint | No | `AWS_ENDPOINT_URL_S3` (left out for Amazon S3) |
| The storage's region | No | `AWS_REGION` |

## 3. Put the server online

On any host, the server needs:

| Setting | Value |
|---|---|
| `PINPOINT_PUBLIC_URL` | The HTTPS address the host gives the server |
| `PINPOINT_DATABASE_URL` | The database's address, kept secret |
| The five picture settings | From step 2, the two key parts kept secret |

The image sets the rest itself: team mode, listening on every address, no sample project. Hold the service to **one copy** of the server, point the host's health check at `/health`, and let it pass its port as `PORT`. [A hosting service for the server](running.md#3-a-hosting-service-for-the-server) explains each of these.

### The worked example: Google Cloud Run

You need the `gcloud` command signed in to a Google Cloud project with Cloud Run, Cloud Build and Artifact Registry turned on, and Pinpoint's repository on your computer, for its Dockerfile and its build recipe:

```
git clone https://github.com/olugbeminiyi2000/Pinpoint.git pinpoint
cd pinpoint
```

The commands below are run in `pinpoint`. They use the region `us-central1`; another region works the same, written in each place.

**a. Turn on Secret Manager**, Google's safe for passwords (free for up to 6 secrets):

```
gcloud services enable secretmanager.googleapis.com
```

**b. Put in the three passwords.** In the Google Cloud console, open **Secret Manager**, check the project's name at the top, and for each one press **Create secret**, type the name, paste the value with nothing after it, and press **Create secret**:

| Secret's name | Value |
|---|---|
| `pinpoint-database-url` | The database's address |
| `pinpoint-pictures-key-id` | The bucket key's id |
| `pinpoint-pictures-secret-key` | The bucket key's secret |

The console keeps them out of your terminal's history.

**c. Let Cloud Run read them.** Cloud Run and Cloud Build run as the project's compute account, named after the project's number. This prints the number:

```
gcloud projects describe <project> --format="value(projectNumber)"
```

Then, for each of the three secrets, with that number:

```
gcloud secrets add-iam-policy-binding pinpoint-database-url --member=serviceAccount:<number>-compute@developer.gserviceaccount.com --role=roles/secretmanager.secretAccessor
```

**d. Build the server's image.** Cloud Build fetches Pinpoint from GitHub at the commit you name, builds the Dockerfile, and keeps the image in your project's Artifact Registry, in the folder `cloud-run-source-deploy`. If your project has never deployed to Cloud Run from source, make that folder once:

```
gcloud artifacts repositories create cloud-run-source-deploy --repository-format=docker --location=us-central1
```

Then build, naming the commit by its whole id (`git rev-parse HEAD` in `pinpoint` prints the one you have):

```
gcloud builds submit --no-source --config deploy/cloudbuild-server.yaml --substitutions _COMMIT=<commit>
```

It ends with `SUCCESS` after a minute or two.

**e. Deploy the service.** Your service's address is known before it exists: `https://pinpoint-<number>.us-central1.run.app`.

```
gcloud run deploy pinpoint --image us-central1-docker.pkg.dev/<project>/cloud-run-source-deploy/pinpoint:<commit> --region us-central1 --allow-unauthenticated --min-instances 0 --max-instances 1 --memory 512Mi --cpu 1 --set-env-vars PINPOINT_PUBLIC_URL=https://pinpoint-<number>.us-central1.run.app,PINPOINT_PICTURE_BUCKET=s3://<bucket>,AWS_ENDPOINT_URL_S3=<endpoint>,AWS_REGION=<region> --set-secrets PINPOINT_DATABASE_URL=pinpoint-database-url:latest,AWS_ACCESS_KEY_ID=pinpoint-pictures-key-id:latest,AWS_SECRET_ACCESS_KEY=pinpoint-pictures-secret-key:latest
```

What the choices mean: anyone may open the address, but nothing works without signing in; at most one copy of the server runs, and none while nobody uses it, which keeps it within Cloud Run's free allowance. The first visit after a quiet spell wakes it, in about two seconds.

**f. Read its start lines.** In the console, open **Cloud Run**, then the service `pinpoint`, then **Logs**. Or:

```
gcloud logging read "resource.type=cloud_run_revision AND resource.labels.service_name=pinpoint" --limit 20 --freshness=15m --format="value(textPayload)"
```

The lines come newest first. The ones to look for, with your own names:

```
Database: PostgreSQL 18.7, tested with Pinpoint.
Pictures: in the bucket "pinpoint-pictures" at <endpoint>.
Pinpoint server: https://pinpoint-<number>.us-central1.run.app (team mode, listening on 0.0.0.0).
Nobody has set this server up yet. Open https://pinpoint-<number>.us-central1.run.app/inbox/setup and enter this setup code:
```

A wrong setting stops the server with a line saying which and why.

## 4. Become the first Owner, and add your app

1. Open `/inbox/setup` on the server's address, enter the setup code from its log, your name, your email and a password. You are the first **Owner**.
2. Press **Add a project**. The **Key** must be the one your app gives `withPinpoint` (`project: "shop"` gives `shop`). Under **Where the app runs**, add the address of your deployed review site. Pinpoint works only on the addresses listed, so add each address reviewers open.

**Do this soon after deploying.** The setup code changes every time the server starts, and a server that sleeps when idle starts again after a quiet spell, about 15 minutes on Cloud Run. If the code is refused, read the new one from the log.

## 5. Point your app at the server

Your app's side was set up by the Quickstart for a server on your computer. For the team server it needs its address, and a review build.

**The address.** In `instrumentation-client.ts`, give the server's address from a setting, so each build can name its own server:

```ts
startPinpoint({
  project: "shop",
  server: process.env.NEXT_PUBLIC_PINPOINT_SERVER ?? "http://localhost:3475",
  build: process.env.PINPOINT_BUILD_INFO,
});
```

Next.js puts only settings whose names start with `NEXT_PUBLIC_` into the page, and fixes their values when the app is built. So the address is set where the app is built, not where it runs.

**The review build.** Build the review site with `npm run build:pinpoint` (the Quickstart's step 8 script), with two settings:

| Setting | Value |
|---|---|
| `NEXT_PUBLIC_PINPOINT_SERVER` | The server's HTTPS address |
| `PINPOINT_ENVIRONMENT` | `demo` for a review site, `production` for the live app |

A review build puts short codes in the page, not your files' paths, so the site's visitors never see how your code is laid out. It must be made from a checkout of a commit, in git: comments find their files and lines by the commit the build was made from. Then deploy the built app wherever it normally goes.

**The worked example:** Pinpoint's sample shop on Cloud Run, built by `deploy/sample.Dockerfile` and `deploy/cloudbuild-shop.yaml`: Cloud Build fetches the commit from GitHub, makes the review build with the server's address, sends its list to the server (step 6), and keeps an image of Next.js's own small server; `gcloud run deploy pinpoint-shop` runs it as in step 3e, with no secrets.

## 6. The build robot

So that a comment made on the review site gets its file and line, the server needs the list the review build made of which code means which file and line. The build robot sends it after each build, and after each deploy says what went out, so fixed comments become live.

1. **Make a CI key.** In the inbox, press **Manage** on the project, open **Keys** and press **Make a key**. Give it a name, choose the role **CI**, and press **Make the key**. It shows two values: `PINPOINT_SERVER`, the server's address, which is not secret, and `PINPOINT_KEY`, the key itself, shown only once.
2. **Keep the key in your CI's secrets**, never in the repository. In GitHub Actions: the repository's **Settings**, **Secrets and variables**, **Actions**. On Google Cloud Build: a secret in Secret Manager, such as `pinpoint-ci-key`, readable by the compute account as in step 3c.
3. **Add two steps** to the job that builds and deploys the review site, in the app's folder, each given `PINPOINT_SERVER` and `PINPOINT_KEY`:
   - after the review build: `npx pinpoint upload-build`
   - after the deploy: `npx pinpoint deploy --env demo` (`--env production` for the live app)

[Setting up the robot](07-agents.md#setting-up-the-robot-ci) has a whole GitHub Actions example. Without the robot, comments still arrive, but carry no file and line.

**The worked example:** `deploy/cloudbuild-shop.yaml` runs `npx pinpoint upload-build` between the review build and the image, with the key read from Secret Manager. Its log says `Uploaded the build of <commit> to sample: 39 files`.

## 7. Invite people

In the inbox, press **Manage** on the project, open **People** and press **Invite someone**. Choose the role under **Joins as**, press **Make the link** and send it. Each person joins with a name, an email and a password of their own. What each role may do is in [A team server on your computer](team-on-your-computer.md), step 3.

Once the developer has installed the script or loader, reviewers sign in to the inbox and press **Start Review** on the project. The new tab uses their Pinpoint account. **End Review** revokes that review session.

## 8. Each developer's agent

On a team server, the `pinpoint` command and the agent tools need a key of their own. Each developer makes one in **Keys**, with the role **Agent**, and gives it on their own computer as `PINPOINT_KEY`, with the server's address as `PINPOINT_SERVER`. [Working on comments](for-developers.md#giving-an-agent-pinpoints-tools) shows where. What the agent does shows in threads as that developer's agent, never as the developer.

## 9. Afterwards

- **A new version of Pinpoint:** build the image at the new commit (step 3d) and deploy it with the same command (step 3e). The comments and pictures stay in the database and the bucket; at its first start the new version brings its tables up to date.
- **Backups:** the comments are in the database and the pictures in the bucket, so their services' own backups and restores keep them.
- **Costs:** the worked example stays within the free plans, except Artifact Registry's free 0.5 GB of images: the server's and the shop's images together are about 0.6 GB, about one US cent a month. Old images can be deleted in Artifact Registry.
- **Taking it down:** `gcloud run services delete pinpoint --region us-central1`. The database and the bucket keep everything until deleted in their own services.

## If something goes wrong

| What you see | Why | What to do |
|---|---|---|
| The setup code is refused | The server started again since, with a new code | Read the new code from the log (step 3f) |
| The deploy says it may not read a secret | Cloud Run's account was not let read it | Step 3c, for that secret |
| `Pinpoint isn't set up for this address (...)` on the review site | The project does not list the address reviewers opened | Add it in the project's **Settings**, under **Where the app runs** |
| `Sign in to leave comments on this app.` | Nobody is signed in, as for any visitor | Press **Sign in** |
| Messages about `401` in the browser's console before signing in | The widget asked the server who you are, and nobody is signed in yet | Nothing: they stop once signed in |
| Comments carry no file and line | The robot did not send the build's list, or the site was built without `build:pinpoint` | Step 6, or build with `npm run build:pinpoint` (step 5) |
| Comments say "With unsaved changes" though the build was made from a commit | Next.js rewrites `next-env.d.ts` on each build, and `@pinpointjs/build-plugin` 0.1.0 counts that as a change | Fixed in 0.1.1: `npm install -D @pinpointjs/build-plugin@latest` in the app, then build again |
| The server stops at start with a line about a setting | A setting is missing or wrong | Do what the line says; [Every setting](running.md#every-setting) lists them all |
