# Running your own Pinpoint

Last updated: 31 Dec 2026, installed from npm (D-207); before that M3 step 16 (the Docker image, D-140; the compose files, D-141; hosted services, D-142; settings, D-143; the server on real accounts, D-145; the plan, D-139). This page says how to run a Pinpoint server of your own: on your own computer, or on hosted services for a team. Pinpoint's server is installed from npm, runs from its source code, or runs from its Docker image. With Docker, the database you pick can run beside it on your own computer (D-141). For a team, the last part says how to put it on hosted services, each service labelled by how sure it is.

## The two sides

Pinpoint has two sides, set up in two different places:

| Side | What it is | Where it runs | Set up by |
|---|---|---|---|
| **In your app** | Two dev packages. The build plugin marks each part of the page with where it is in your code, as the app is built or started. The loader, a few lines in your app, loads the widget (the blue button and the comment bar) when someone turns Pinpoint on. The widget itself is not in your app: the loader fetches it from the server | Inside your app, wherever your app runs | The [Quickstart](adding-to-your-app.md), steps 5 to 9, once |
| **Pinpoint's server** | One program. It keeps comments in a database and pictures in a folder or a bucket, hands the widget to your app, and serves the inbox | On your computer, or on a hosting service for a team | This page, and the pages after it |

So two addresses open in the browser: your app (such as `http://localhost:3000`) and the inbox on the server (`http://localhost:3475/inbox/`). The database and the picture store are never opened directly: only the server reaches them. Your app finds the server by the address given to `startPinpoint` in the Quickstart's step 7.

A third part is optional: the `pinpoint` command and the agent tools, on each developer's computer, which read comments from the server ([Working on comments](for-developers.md)).

Everything below sets up the server's side. Your app's side does not change when the server does, except that address: a server that moves, to a hosting service for example, means a new address in `startPinpoint`.

## What you choose

Running Pinpoint's server means four choices. Each has a default, so a first try needs none of them.

| Choice | Options | Default |
|---|---|---|
| **The mode** | `local`: no sign-in, this computer only, for one developer. `team`: people sign in, with roles, for a team | `local` |
| **The database** (where comments are kept) | PostgreSQL, SQLite, MySQL, TiDB, SQL Server or MongoDB, on your own computer or a hosted service. [Layer 6](06-storage.md) explains each | Installed from npm: a SQLite file. From the source code: PostgreSQL in Docker |
| **Where pictures go** | a folder on the server's disk, or a bucket on any store that speaks S3 (Amazon S3, Cloudflare R2, Backblaze B2, Neon Object Storage, MinIO, ...) | a folder |
| **Where the server runs** | your own computer, a server of your own, or any hosting service that runs a Docker image | your own computer |

## Where the settings are written

Pinpoint has no settings screen for these choices. The server reads them once, when it starts, from **environment variables**: names with values that a program receives from whatever starts it, such as `PINPOINT_DATABASE_URL=postgres://...`. A database address and a bucket's key hold passwords, and environment variables keep them out of the code, out of the database and out of the repository.

The names are the same however Pinpoint runs, on your computer or on a hosting service; only where they are written changes:

| How Pinpoint runs | Where its settings are written |
|---|---|
| Installed from npm | In the terminal, before `npx pinpoint-server`: `$env:PINPOINT_MODE="team"` in PowerShell, `export PINPOINT_MODE=team` on macOS and Linux. They last as long as that terminal |
| From the source code | In the terminal, before `npm run server`: `$env:PINPOINT_MODE="team"` in PowerShell, `export PINPOINT_MODE=team` on macOS and Linux. They last as long as that terminal |
| The Docker image | `-e PINPOINT_MODE=team` on the `docker run` line |
| The compose files | The `environment:` part of the file in `deploy/`, filled in already |
| A hosting service | Its settings page, usually called **Environment** or **Variables**: each name and value added there, kept secret by the service and handed to Pinpoint at every start |

Every name the server reads is in [Every setting](#every-setting), at the end of this page. Four things to know:

- **A misspelt name stops the server.** At start, every name that begins with `PINPOINT_` must be one Pinpoint knows, or the server refuses to start and says the setting it most likely meant: `PINPOINT_DATABSE_URL is not a setting Pinpoint knows. Did you mean PINPOINT_DATABASE_URL?`. Without this, the server would never see the misspelt setting and would quietly use its default: in the image, a SQLite file inside the container, lost with the next fresh disk. A wrong value stops it too, with what was wrong: `PINPOINT_MODE "teams" is not "local" or "team".`
- **Pictures use Amazon's names** (`AWS_ACCESS_KEY_ID`, `AWS_REGION`, ...), as every tool that speaks S3 does, whichever store holds the bucket. Other programs share those names, so they are not checked for spelling; a wrong one is caught by the test file the server writes in the bucket at start.
- **A hosting service's own names are not read.** A service that sells a database often hands its address to programs as `DATABASE_URL`. Pinpoint reads only `PINPOINT_DATABASE_URL`, so copy the value into it. This is on purpose: a computer running another app may hold that app's `DATABASE_URL`, and Pinpoint must never make its tables in someone else's database. The one exception is the port: in team mode, Pinpoint listens on the `PORT` a hosting service passes when `PINPOINT_PORT` is not set.
- **`.env.accounts` is not a Pinpoint setting.** It is the file Pinpoint's own test runner reads to test on real accounts (`docs/accounts/`). It holds several accounts at once, so each has a name of its own (`NEON_DATABASE_URL`, `TIDB_DATABASE_URL`, ...), which the runner hands to the tests. A real server has one database and one picture store, and uses the names above.

## Installed from npm

This runs the server's side ([the two sides](#the-two-sides)), with nothing but Node.js 20.12 or later (22 or later for pictures in an S3 bucket). The server is one npm package, `@pinpointjs/server`, with the widget and the inbox already built inside it. The [Quickstart](adding-to-your-app.md) takes it from here to your first comment on your own app.

1. Make a folder for the server and install it there:

   ```
   mkdir pinpoint-server
   cd pinpoint-server
   npm init -y
   npm install @pinpointjs/server
   ```

2. On npm 12 (`npm -v` says which), let SQLite's driver build, which npm 12 skips unless it is allowed. With npm 10 or 11, skip this (npm 11's warning about `better-sqlite3` and allowScripts can be ignored: it still runs the step):

   ```
   npm install-scripts approve better-sqlite3
   npm rebuild better-sqlite3
   ```

3. For another database, or for a team, set the server's settings in the same terminal ([Where the settings are written](#where-the-settings-are-written) shows how; [Every setting](#every-setting) lists them all). With none, it keeps comments in a SQLite file.

4. Start the server, in `pinpoint-server` each time:

   ```
   npx pinpoint-server
   ```

   It checks the database and the pictures, then says where it is:

   ```
   Database: SQLite 3.53.2, tested with Pinpoint.
   Pictures: in the folder /home/ada/pinpoint-server/pinpoint-data/pictures.
   Pinpoint server: http://localhost:3475 (local mode, this machine only).
   ```

   With no database or picture settings, its data is in `pinpoint-data`, in the folder it starts in. Started in another folder, it makes a new, empty one there.

5. In team mode, the first start prints a one-time setup code. Open `/inbox/setup` on the server's address, enter the code, your name, email and a password: you are the first **Owner**, and invite everyone else from the inbox.

A newer version of Pinpoint is installed the same way, in `pinpoint-server`: `npm install @pinpointjs/server@latest`. The data stays where it is.

## From the source code

This runs the server's side ([the two sides](#the-two-sides)) from Pinpoint's own repository, for trying the sample shop or changing Pinpoint. It needs Node.js 20.12 or later (22 or later for pictures in an S3 bucket: Amazon's S3 library stops supporting 20 in early January 2027), and Docker for the default database. For a first try without Docker, `PINPOINT_DATABASE_URL=sqlite:.data/pinpoint.db` keeps comments in one file beside the pictures.

1. Get Pinpoint's source code and, in its folder, install what it uses:

   ```
   npm install
   ```

2. Build the widget and the inbox, which the server serves:

   ```
   npm run build -w @pinpointjs/widget
   npm run build -w @pinpointjs/inbox
   ```

3. Start a database. The default is Pinpoint's own PostgreSQL in Docker:

   ```
   npm run db:up
   ```

   Or name another database with `PINPOINT_DATABASE_URL` (one empty database of its own; [layer 6](06-storage.md#4-how-it-works-step-by-step) shows each address).

4. For a team, set the server's settings in the same terminal ([Where the settings are written](#where-the-settings-are-written) shows how; [Every setting](#every-setting) lists them all):

   ```
   PINPOINT_MODE=team
   PINPOINT_HOST=0.0.0.0
   PINPOINT_PUBLIC_URL=https://pinpoint.example.com
   ```

   and, for pictures in a bucket, the five picture settings ([layer 6](06-storage.md#8-how-to-change-or-replace-it)).

5. Start the server:

   ```
   npm run server
   ```

   It checks the database and the pictures, then says where it is:

   ```
   Database: PostgreSQL 17.2, tested with Pinpoint.
   Pictures: in the folder /home/ada/pinpoint/packages/server/.data/pictures.
   Pinpoint server: http://localhost:3475 (local mode, this machine only).
   ```

6. In team mode, the first start prints a one-time setup code. Open `/inbox/setup` on the server's address, enter the code, your name, email and a password: you are the first **Owner**, and invite everyone else from the inbox.

## With Docker: one image

This runs the server's side ([the two sides](#the-two-sides)). A Docker image is a sealed box with a program and everything it needs to run. Pinpoint's holds Node.js 24, the server, the widget it hands to apps and the inbox it serves. Anyone with Docker runs it with one command, on their own computer or on any hosting service that runs containers, and it behaves the same everywhere: no Node.js to install and nothing to build.

The image is not on a registry yet, so build it once from the source code, in Pinpoint's folder:

```
docker build -t pinpoint .
```

Then run it:

```
docker run -p 3475:3475 -v pinpoint-data:/data pinpoint
```

With no settings it runs as a team server with everything in one place, the `/data` folder, which `-v pinpoint-data:/data` keeps in a Docker volume between runs:

```
Database: SQLite 3.53.2, tested with Pinpoint.
Pictures: in the folder /data/pictures.
Pinpoint server: http://localhost:3475 (team mode, listening on 0.0.0.0).

Nobody has set this server up yet. Open http://localhost:3475/inbox/setup and enter this setup code:

  S2XC-YCNU-W5EU
```

Open the address, enter the code and become the first **Owner**. The server starts with no projects: add your app's project in the inbox. (Run from the source code, it also makes the sample app's project, which the image leaves out.)

Every setting is given with `-e`, so one image serves everyone. The ones a real server needs:

| Setting | In the image | Change it to |
|---|---|---|
| `PINPOINT_PUBLIC_URL` | `http://localhost:3475` | the address people reach it at, such as `https://pinpoint.example.com` |
| `PINPOINT_DATABASE_URL` | `sqlite:/data/pinpoint.db` | another database's address ([layer 6](06-storage.md)) |
| `PINPOINT_PICTURE_DIR` | `/data/pictures` | another folder, or use a bucket instead ([layer 6](06-storage.md#8-how-to-change-or-replace-it)) |
| `PINPOINT_MODE` | `team` | leave it: local mode listens only inside the container, where nobody can reach it |
| `PINPOINT_SAMPLE_PROJECT` | `off` | `on` to make the sample app's project, for trying Pinpoint with the sample app |

For example, on Neon with pictures in Cloudflare R2:

```
docker run -p 3475:3475 \
  -e PINPOINT_PUBLIC_URL=https://pinpoint.example.com \
  -e PINPOINT_DATABASE_URL="postgresql://pinpoint:<password>@ep-quiet-sky-123456.us-east-2.aws.neon.tech/pinpoint?sslmode=verify-full" \
  -e PINPOINT_PICTURE_BUCKET=s3://team-pictures/pinpoint/ \
  -e AWS_ENDPOINT_URL_S3=https://<account>.r2.cloudflarestorage.com \
  -e AWS_REGION=auto -e AWS_ACCESS_KEY_ID=<key id> -e AWS_SECRET_ACCESS_KEY=<secret> \
  pinpoint
```

- **The health check.** Every 30 seconds Docker asks the server's `/health` address whether it answers; after three missed answers in a row it marks the container unhealthy, and a host set to restart unhealthy containers restarts it. It asks only whether the server answers, not whether the database does: when a database is away, restarting Pinpoint would not bring it back, and restarting it again and again would only add to the trouble.
- **HTTPS in front.** People sign in through the server, so a real one is reached over HTTPS, from the hosting service or a proxy in front of it; the server marks its sign-in cookie for HTTPS when reached that way.
- **The server's own commands** run in the same image: `docker exec <container> node --import tsx src/main.ts reset-password ada@example.com` prints a link that sets a new password ([layer 5](05-server.md#4-how-it-works-step-by-step)).
- **What is in it:** the server and its shared shapes as source, run by tsx; the built widget and inbox; the packages the server needs to run, and none it needs only to be built or tested. Never any `.env` file: `.dockerignore` keeps them out. It runs as the ordinary `node` user, not as root.

## On your own computer: the database you pick, beside it

This runs the server's side ([the two sides](#the-two-sides)), with its database. The `deploy` folder holds one compose file for each database Pinpoint offers. A compose file tells Docker which programs to start together, how they reach each other, and where they keep their data. Each one here starts the Pinpoint image with its database beside it, ready to use; you pick a file, and Docker builds the image the first time.

| You want | Run, from the Pinpoint folder |
|---|---|
| SQLite: the simplest, one file beside the pictures | `docker compose -f deploy/sqlite.yaml up -d` |
| PostgreSQL 17 | `docker compose -f deploy/postgres.yaml up -d` |
| MySQL 8.4 | `docker compose -f deploy/mysql.yaml up -d` |
| SQL Server 2025 (the free Express edition) | `docker compose -f deploy/mssql.yaml up -d` |
| MongoDB 8.0 | `docker compose -f deploy/mongodb.yaml up -d` |

Pictures go in a folder in Pinpoint's own volume. To keep them in a bucket instead, add `-f deploy/minio.yaml` after the database's file: it starts MinIO, a free program that keeps files the way Amazon S3 does, and makes the bucket `pinpoint-pictures` the first time. For example:

```
docker compose -f deploy/postgres.yaml -f deploy/minio.yaml up -d
```

Then:

1. `docker compose -f deploy/<file>.yaml logs pinpoint` shows the server's first lines: which database it reached, where pictures go, and a setup code.
2. Open `http://localhost:3475` and make the first Owner with the setup code.
3. `docker compose -f deploy/<file>.yaml down` stops it all and keeps the data. Adding `-v` also deletes the data: the database, the pictures and the comments.

What to know:

- **One at a time.** Every file starts the same set, named `pinpoint-server`. Stop one with `down` before starting another: otherwise the first file's database keeps running beside the new one, unused. Each database keeps its own data, so going back to a file finds its comments again.
- **The databases are private.** Only Pinpoint reaches them, inside the network Docker makes for the set; none of their ports is opened on the computer. Their passwords are set by `PINPOINT_DB_PASSWORD` (`pinpoint` when unset; SQL Server asks for upper and lower case letters, a number and a sign, so its default is `Pinpoint-local-1`). MinIO's is `PINPOINT_BUCKET_PASSWORD`. Set them before the first start: a database keeps the password it was made with.
- **Another port.** `PINPOINT_HOST_PORT=3480` puts Pinpoint on port 3480 of the computer instead of 3475; its address follows.
- **Reached by others.** Set `PINPOINT_PUBLIC_URL` to the address people use, with HTTPS in front, as for the single image.
- **MongoDB** does transactions only on a replica set, a group of copies that agree on every change. The file starts a replica set of one, set up the first time by its health check.
- **SQL Server** needs 2 GB of memory of its own, so Docker needs about 3 GB in all. A one-time step makes the database with `READ_COMMITTED_SNAPSHOT` on, which Pinpoint needs so that reading never waits for a change still going on.
- **MySQL 8** signs a user in the first time with its public key. The file lets Pinpoint fetch the key (`allowPublicKeyRetrieval=true`), which is safe only in a private network like this one. Over the internet, use an encrypted connection instead: hosted MySQL services ask for one anyway. When it is missing, Pinpoint's start message says what to add.

Each file was started here and used for real, on 26 Dec 2026: the first Owner made, a project added, a comment left from the widget with a picture, and the comment and picture read back the same. SQLite, PostgreSQL 17.12, MySQL 8.4.13, SQL Server 2025 (17.0) and MongoDB 8.0.40 passed, each with pictures in a folder; PostgreSQL also with pictures in MinIO, started twice to check the bucket step finds the bucket already there.

## On hosted services

A Pinpoint server can keep its comments and pictures with hosted services instead of on its own computer. From your computer, that keeps them safe online and lets you try a service before a team relies on it; for a team, it is how Pinpoint lives on the internet. A team's Pinpoint takes three parts, each from a service of your choice: **a database** for the comments, **a picture store** for the pictures, and **a hosting service** that runs the server. They need not come from the same company: Pinpoint reaches the database and the picture store by their addresses, wherever they are.

Step by step, from your computer, for each service run on a real account:

- [Your comments on Neon](hosted/neon.md) (PostgreSQL)
- [Your comments on TiDB Cloud](hosted/tidb.md) (speaks MySQL)
- [Your comments on MongoDB Atlas](hosted/atlas.md)
- [Your pictures on Neon Object Storage](hosted/neon-storage.md)

The rest of this part says what every service must offer, and lists others expected to work.

Each service below carries one of two labels, so you know how sure each is:

| Label | Means |
|---|---|
| **Run on a real account** | On a real account of that service, on its free plan, 26 Dec 2026: Pinpoint's whole test suite passed, and the Docker image ran on it with the address written as this guide gives it (the first Owner made, a project, a comment from the widget with a picture, both read back, and all kept across a restart). Its test page, under Improve Pinpoint on the docs site, shows how that was done. |
| **Expected to work** | Not run here. It is the same program as a tested one (a hosted PostgreSQL is PostgreSQL), or a store speaking the same S3 language as the tested ones. If something fails, Pinpoint's start message says what it met. |

### 1. A database

Whatever the service, Pinpoint needs:

- **An empty database of its own**, and a user who may make tables in it. At its first start Pinpoint makes its tables; at every later start it brings them up to date.
- **Room for its connections:** up to 10 at once on the SQL databases, 20 on MongoDB. The smallest free MySQL plans allow 5, which is too few.
- **The direct address**, not one through a pooler that shares one connection among many programs query by query. Pinpoint keeps one connection for the whole of each change.
- **An encrypted connection** across the internet. Every service below asks for one; the address says so, as shown.

| Service | Program | Label | What to know |
|---|---|---|---|
| **Neon** | PostgreSQL | Run on a real account | In **Connect**, turn **Connection pooling** off before copying the address; it ends with `?sslmode=require`: change that to `?sslmode=verify-full` (see "The database's certificate" below). The server itself was run on it with that address. [Step by step](hosted/neon.md) |
| **TiDB Cloud Starter** | TiDB (speaks MySQL) | Run on a real account | Make a database of its own in its SQL editor (`create database pinpoint`), then add the encryption setting to the address: `mysql://<user>:<password>@<host>:4000/pinpoint?ssl={"rejectUnauthorized":true}`. [Step by step](hosted/tidb.md) |
| **MongoDB Atlas** | MongoDB | Run on a real account | Put the database's name in the address: `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/pinpoint?...` (without one, Pinpoint uses `pinpoint`). Atlas lets in only the addresses on its **Network Access** list: see "Letting the server in" below. [Step by step](hosted/atlas.md) |
| **Supabase** | PostgreSQL | Expected to work | Use the direct connection, or the **session** pooler (port 5432), which keeps one connection for each program; never the **transaction** pooler (port 6543). Add `?sslmode=verify-full`, and give Pinpoint Supabase's certificate authority (below). |
| **Amazon RDS or Aurora, Azure Database, Google Cloud SQL** for PostgreSQL | PostgreSQL | Expected to work | The database's own address, with `?sslmode=verify-full`. Amazon RDS and Google Cloud SQL need their certificate authority given to Pinpoint (below); Azure's certificates are trusted already. |
| **Any hosted MySQL** (Amazon RDS, Azure Database, Google Cloud SQL, Aiven, ...) | MySQL | Expected to work | Add `?ssl={"rejectUnauthorized":true}`. Without an encrypted connection MySQL 8 refuses a user's first sign-in, and Pinpoint's start message says to add it. MySQL's default text rule is fine: Pinpoint's tests passed on it too. |
| **Amazon RDS for SQL Server, Azure SQL Database** | SQL Server | Expected to work | `mssql://<user>:<password>@<host>:1433/pinpoint`. The database needs `alter database [pinpoint] set read_committed_snapshot on` (Azure SQL Database has it on already); the server refuses to start without it and says so. The start check names Azure SQL as not tested. |

**The database's certificate.** Across the internet, Pinpoint checks that the database is the one named in its address, by its certificate, before sending the password:

- **On PostgreSQL write `sslmode=verify-full`.** The PostgreSQL library Pinpoint uses checks fully for `require` too, today, but prints a security warning in the server's log for it, and its next major version will stop checking the certificate for `require`. `verify-full` keeps the check and the log clean. Run on Neon with both: the same result, without the warning.
- **A service that signs its certificates itself** (Amazon RDS and Aurora, Supabase, Google Cloud SQL; not Neon, TiDB Cloud, MongoDB Atlas or Azure) is refused as untrusted until Pinpoint is given that service's certificate authority: a file the service offers to download (Amazon's "global bundle", Supabase's "SSL certificate" in its database settings, Cloud SQL's "server CA"). Put the file where the server can read it and set `NODE_EXTRA_CA_CERTS` to its path, such as `NODE_EXTRA_CA_CERTS=/data/db-ca.pem` with the file in the image's `/data` volume, or a "secret file" where the hosting service offers one. Node.js reads it at start, for every database. This is expected to work: no such service has been run here.
- **Never turn the check off** (`sslmode=no-verify`, `rejectUnauthorized: false`, `trustServerCertificate=true`) on a database across the internet: anyone between the server and the database could read the password. `trustServerCertificate=true` in `deploy/mssql.yaml` is only for the SQL Server inside Docker's private network.

**Letting the server in.** Some services let in only the computers on a list, MongoDB Atlas among them. Many hosting services give a server no fixed address on the internet; for those, the list needs "allow from anywhere" (`0.0.0.0/0` on Atlas), and the database's password is then the only lock, so use a long generated one. If the hosting service offers a fixed outgoing address, put that on the list instead.

### 2. A picture store

**A folder** works only where the server has a disk that survives restarts and new versions: many hosting services start each version on a fresh disk, and the pictures would be lost. Where the service offers a lasting disk (often called a volume), mount it at `/data`; the image keeps its pictures in `/data/pictures`.

**A bucket** suits a hosted server better. Make the bucket first, make a key that may read, write and delete in that bucket only, and give Pinpoint five settings:

| Setting | Holds |
|---|---|
| `PINPOINT_PICTURE_BUCKET` | `s3://` and the bucket's name, as in `s3://team-pictures`; a part of the bucket may follow, as in `s3://team-pictures/pinpoint/` |
| `AWS_ENDPOINT_URL_S3` | the storage's address (left out for Amazon S3) |
| `AWS_REGION` | its region |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | the key's two parts |

The bucket stays private: pictures go through the server, which checks who is asking, so nothing needs to be made public. At start Pinpoint writes, reads and deletes a small test file, and says in plain words if the bucket is missing or the key is refused.

| Service | `AWS_ENDPOINT_URL_S3` | `AWS_REGION` | Label |
|---|---|---|---|
| **Neon Object Storage** | the endpoint on the branch's storage page | the region on the same page | Run on a real account ([step by step](hosted/neon-storage.md)) |
| **Amazon S3** | leave it out | the bucket's region, such as `eu-west-1` | Expected to work |
| **Cloudflare R2** | `https://<account id>.r2.cloudflarestorage.com` | `auto` | Expected to work |
| **Backblaze B2** | `https://s3.<region>.backblazeb2.com` | the region in that address, such as `us-west-004` | Expected to work |
| **DigitalOcean Spaces** | `https://<region>.digitaloceanspaces.com` | the region, such as `nyc3` | Expected to work |
| **Google Cloud Storage** | `https://storage.googleapis.com` | `auto` | Expected to work: its keys are HMAC keys, made in Cloud Storage's settings under **Interoperability** |

Amazon's S3 library adds a checksum to every upload by default, and some storages refuse what they do not know. For a storage reached by its own address (every row above but Amazon S3), Pinpoint sends checksums only where S3 requires them (D-142).

### 3. A hosting service for the server

Any hosting service that runs a Docker image can run Pinpoint: container services such as Render, Railway, Fly.io, Google Cloud Run, Azure Container Apps or AWS App Runner, or a server of your own with Docker installed. **Google Cloud Run has been run for real**: Pinpoint's own live demo runs on it, step by step in [For a team, on the internet](for-a-team.md) (D-210). The others are **expected to work**. What the service must offer:

- **It runs the image**, built from this repository's `Dockerfile` (most services build it themselves from a Git repository) or taken from a registry you push it to.
- **An HTTPS address.** Container services give one; on a server of your own, put a proxy that does HTTPS in front (Caddy, nginx, Traefik).
- **Settings kept secret.** The database address and the bucket key hold passwords: put them in the service's secret settings, never in a file in the repository.
- **One copy of the server.** Pinpoint keeps the setup code and its count of failed sign-ins in the server's own memory, and signs picture addresses with a secret each copy makes for itself. More than one copy behind one address has not been tested; set the service to run exactly one.

Then:

1. **Get the database address and the picture settings** from sections 1 and 2.
2. **Make a new service** on the hosting service, from your copy of the Pinpoint repository (or from the image).
3. **Give it the settings:**

   | Setting | Value |
   |---|---|
   | `PINPOINT_PUBLIC_URL` | the HTTPS address the service gives, such as `https://pinpoint-team.example.com`. Pinpoint marks its sign-in cookie for HTTPS only when this starts with `https://` |
   | `PINPOINT_DATABASE_URL` | the database's address |
   | the five picture settings | from section 2 (or a lasting disk at `/data` for a folder) |

   The image already sets the rest: team mode, listening on every address, port 3475, no sample project.
4. **The port:** the server listens on port 3475; tell the service so. A service that chooses the port itself and passes it as `PORT` needs nothing more: in team mode Pinpoint listens on that port, and the image's health check follows it. A service that passes it under another name: set `PINPOINT_PORT` to it.
5. **The health check:** point it at `/health`. It says only whether the server answers.
6. **Start it** and read its log. The first lines say which database it reached and where pictures go, then, while no Owner exists yet, a **setup code**. A setting that is wrong stops the server with a line saying which and why.
7. **Open the HTTPS address**, make the first Owner with the setup code, then add your projects and invite your team.

**After a restart** the server makes a new secret, so a picture address it signed before stops working; a page open at the time shows the picture again once reloaded. Picture addresses last 10 minutes anyway.

### A worked example: everything on real-account services

Neon for the comments and Neon Object Storage for the pictures, both run on a real account and free with no card; the server on a container service. The service's settings:

```
PINPOINT_PUBLIC_URL=https://pinpoint-team.example.com
PINPOINT_DATABASE_URL=postgresql://neondb_owner:<password>@ep-<words>-<numbers>.us-east-2.aws.neon.tech/pinpoint?sslmode=verify-full
PINPOINT_PICTURE_BUCKET=s3://pinpoint-pictures
AWS_ENDPOINT_URL_S3=<the endpoint on Neon's storage page>
AWS_REGION=<the region on the same page>
AWS_ACCESS_KEY_ID=<key id>
AWS_SECRET_ACCESS_KEY=<secret>
```

The database `pinpoint` is made first, empty, with `create database pinpoint` in Neon's SQL Editor, so Pinpoint's tables have a database of their own.

## Every setting

Every environment variable the server reads; it reads no others. The image sets five of them, marked "image:". A server on a hosting service usually needs only `PINPOINT_PUBLIC_URL`, `PINPOINT_DATABASE_URL` and the bucket's settings.

**Pinpoint's own:**

| Setting | What it does | When not set |
|---|---|---|
| `PINPOINT_MODE` | `local`: no sign-in, this computer only, for one developer. `team`: people sign in, with roles | `local`; image: `team` |
| `PINPOINT_HOST` | In team mode, the network address the server listens on: `0.0.0.0` for every address. Local mode always listens on this computer only | `127.0.0.1`; image: `0.0.0.0` |
| `PINPOINT_PORT` | The port it listens on | In team mode, the `PORT` a hosting service passes; otherwise `3475` |
| `PINPOINT_PUBLIC_URL` | The address people reach it at. When it starts with `https://`, the sign-in cookie is sent over HTTPS only | `http://localhost:` and the port |
| `PINPOINT_DATABASE_URL` | The database's address ([layer 6](06-storage.md#4-how-it-works-step-by-step) shows each kind) | Pinpoint's own PostgreSQL in Docker (`npm run db:up`); image: `sqlite:/data/pinpoint.db` |
| `PINPOINT_PICTURE_DIR` | The folder pictures are kept in | `.data/pictures` in the server's folder; image: `/data/pictures` |
| `PINPOINT_PICTURE_BUCKET` | A bucket to keep pictures in instead, as `s3://<bucket>` or `s3://<bucket>/<part>/` | Not used: pictures go in the folder |
| `PINPOINT_SECRET` | Signs the picture addresses the server hands out, which last 10 minutes | A new random one at each start |
| `PINPOINT_SAMPLE_PROJECT` | `on` or `off`: whether the sample app's project is made at start | `on`; image: `off` |
| `PINPOINT_AGENTS_NEED_CLEARING` | `on` or `off`: whether a coding agent waits until a developer clears a comment before it can read or work on it ([Comments and coding agents](for-developers.md#comments-and-coding-agents)) | `on` |
| `PINPOINT_AUTHOR_NAME`, `PINPOINT_AUTHOR_EMAIL` | In local mode, who the comments are by | `Local reviewer`, `reviewer@localhost` |
| `PINPOINT_WIDGET_DIR`, `PINPOINT_INBOX_DIR` | Where the built widget and inbox are | Their places in the source and in the image; nobody needs to change them |

**The bucket's**, read only when `PINPOINT_PICTURE_BUCKET` is set, under the names Amazon's tools use:

| Setting | What it does | When not set |
|---|---|---|
| `AWS_ENDPOINT_URL_S3` (or `AWS_ENDPOINT_URL`) | The store's address | Amazon S3 |
| `AWS_REGION` (or `AWS_DEFAULT_REGION`) | The store's region | `us-east-1` |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | The key's two parts | Any other way Amazon's library finds keys, such as a server's own role on AWS |
| `AWS_SESSION_TOKEN` | A third part, for short-lived keys on Amazon only | Not used |

**Node.js's own**, read by Node.js for every program: `NODE_EXTRA_CA_CERTS`, the path of a certificate authority's file, for a database that signs its certificates itself ("The database's certificate" in [1. A database](#1-a-database)).

**Read by other parts of Pinpoint**, never by the server, which lets them be when they sit beside its settings: `PINPOINT_KEY`, `PINPOINT_SERVER`, `PINPOINT_PROJECT` (the agent's command and MCP server), `PINPOINT_ENVIRONMENT`, `PINPOINT_BUILD`, `PINPOINT_BUILD_INFO` (the build plugin), `PINPOINT_DB_PASSWORD`, `PINPOINT_BUCKET_PASSWORD`, `PINPOINT_HOST_PORT` (the compose files), `PINPOINT_ACCOUNTS_FILE` and every name beginning `PINPOINT_TEST_` (Pinpoint's own tests).
