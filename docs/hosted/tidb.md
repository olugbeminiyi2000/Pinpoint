# Your comments on TiDB Cloud

TiDB is a database that speaks MySQL's language, with an engine of its own; Pinpoint reaches it as it reaches MySQL. TiDB Cloud Starter is TiDB run for you on the internet. This page moves your Pinpoint server's comments there. The server keeps running on your computer as before; only where it keeps comments changes, and your app's side of Pinpoint does not change at all ([the two sides](../running.md#the-two-sides)). Pictures stay in a folder on your computer, unless you also follow [Your pictures on Neon Object Storage](neon-storage.md).

**Label: run on a real account.** The Pinpoint server ran on TiDB Cloud Starter (TiDB 8.5.3) on 26 Dec 2026 with an address written as this page gives it: the first Owner made, a project added, a comment from the widget with a picture, all read back the same and all kept across a restart (D-145).

TiDB Cloud Starter is free with no card (TiDB's own pages, 25 Dec 2026): up to five free instances, each with 5 GiB of space, 50 million "request units" of work a month, and up to 400 connections at once.

You need:

- **Pinpoint working on your computer**, from its source code: steps 1 to 3 of the [Quickstart](../adding-to-your-app.md).
- **A browser** for TiDB Cloud's console.

## 1. Make the account and an instance

1. Open <https://tidbcloud.com> and sign up (with Google, GitHub, Microsoft or an email address). No card is asked for.
2. Make a **Starter** instance, the free one. If TiDB Cloud made one for you when you signed up (often called `Cluster0`), you can use that.
   - **Name:** any name you like. Pinpoint never uses it: it reads the database's address.
   - **Region:** the one closest to where the server runs; today that is your computer. Every query crosses the internet, so closer is faster.
3. Wait until the instance says it is available (a minute or so).

## 2. Make a database for Pinpoint

Pinpoint wants an empty database of its own: at its first start it makes its tables there.

1. Open the instance's **SQL Editor**.
2. Run:

   ```
   create database pinpoint;
   ```

If the same instance runs Pinpoint's tests ([Testing on TiDB Cloud](../accounts/tidb.md)), that is fine: the tests make and delete only databases whose names start with `pinpoint_test_`.

## 3. Put the address together

TiDB Cloud does not hand out one address to copy, so you put it together from the parts it shows.

1. On the instance's page, choose **Connect**, and keep the connection type **Public**.
2. Choose **Generate Password** (or **Reset Password**) and copy the password at once: TiDB Cloud shows it only this one time.
3. Note the **host** (something like `gateway01.<region>.prod.aws.tidbcloud.com`), the **port** (`4000`) and the **user** (a code, a dot and `root`, such as `2abc3DEFgh4.root`).
4. Put them into one address, in this order:

   ```
   mysql://<user>:<password>@<host>:4000/pinpoint?ssl={"rejectUnauthorized":true}
   ```

   For example: `mysql://2abc3DEFgh4.root:<password>@gateway01.eu-central-1.prod.aws.tidbcloud.com:4000/pinpoint?ssl={"rejectUnauthorized":true}`.

The end of the address, `ssl={"rejectUnauthorized":true}`, turns on an encrypted connection that checks the database is the one named in the address. TiDB Cloud takes no other kind. Write it exactly as shown, braces and quotes included.

The address holds the password. Keep it in a password manager, never in a file in a repository, a chat or a commit.

## 4. Start the server with it

In `pinpoint-server`, stop the server if it is running (Ctrl+C in its terminal), then start it with the address. The single quotes keep the address whole, quotes and braces included. In PowerShell:

```
$env:PINPOINT_DATABASE_URL='mysql://<user>:<password>@<host>:4000/pinpoint?ssl={"rejectUnauthorized":true}'
npx pinpoint-server
```

On macOS and Linux:

```
export PINPOINT_DATABASE_URL='mysql://<user>:<password>@<host>:4000/pinpoint?ssl={"rejectUnauthorized":true}'
npx pinpoint-server
```

The first start makes Pinpoint's tables, then says which database it reached:

```
Database: TiDB 8.5.3, a look-alike tested with Pinpoint.
Pictures: in the folder .../pinpoint-server/pinpoint-data/pictures.
Pinpoint server: http://localhost:3475 (local mode, this machine only).
```

"A look-alike" means a database that speaks the language of one Pinpoint is tested on (MySQL) with an engine of its own, and has had a test round of its own. Your version number may differ.

The setting lasts as long as that terminal: in a new terminal, set it again before `npx pinpoint-server`. From the source code, start it with `npm run server` in `pinpoint`. With the Docker image instead, set it the same way, then pass it on by name alone, so the terminal hands the value over untouched: `docker run -p 3475:3475 -v pinpoint-data:/data -e PINPOINT_DATABASE_URL pinpoint` ([With Docker](../running.md#with-docker-one-image)).

## 5. Check it works

1. Open `http://localhost:3475/inbox/`. The database is new, so your projects are not in it: comments do not move from one database to another.
2. Add your app's project again, with the **same key** as before (`shop` in the Quickstart). Your app names the project by that key, so it needs no change.
3. Leave a comment from your app, as in the Quickstart's step 13. It shows in the inbox.
4. Stop the server and start it again with the same setting. The comment is still there: it lives in TiDB Cloud now.
5. In TiDB Cloud's SQL Editor, run `show tables from pinpoint;`: Pinpoint's tables are there, `comments` among them.

To go back to the database on your computer, start the server in a new terminal, without the setting. Its comments are where you left them.

## If something goes wrong

When the server cannot use the database, it stops with one line: `Pinpoint: cannot reach the database at <host> (...)`. What is in the brackets is the database's own words, and says which case it is:

| In the brackets | Why | What to do |
|---|---|---|
| `Access denied for user ...` | The user or the password is wrong, or the password was reset | Check the user (with its code and `.root`); make a new password with **Reset Password** |
| `Unknown database 'pinpoint'` | Step 2 was skipped, or ran on another instance | Run `create database pinpoint;` in the SQL Editor of the instance the address names |
| words about an insecure connection or transport | The `ssl=...` part is missing or was changed on the way | Write the end of the address exactly as in step 3, inside single quotes |
| `getaddrinfo ENOTFOUND ...` or a timeout | The host is mistyped, or TiDB Cloud cannot be reached from your network | Check the host against the **Connect** window |

## Afterwards

- **The instance can stay.** It costs nothing within the free quota, and TiDB Cloud's console shows how much is used.
- **A leaked password:** choose **Reset Password** in the **Connect** window, put the new password in the address, and start the server with it.
- **For a team,** a server on a hosting service uses the same address: [A hosting service for the server](../running.md#3-a-hosting-service-for-the-server).
