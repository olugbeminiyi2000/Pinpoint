# Your comments on Neon

Neon runs PostgreSQL for you on the internet. This page moves your Pinpoint server's comments there. The server keeps running on your computer as before; only where it keeps comments changes, and your app's side of Pinpoint does not change at all ([the two sides](../running.md#the-two-sides)). Pictures stay in a folder on your computer, unless you also follow [Your pictures on Neon Object Storage](neon-storage.md).

**Label: run on a real account.** The Pinpoint server ran on Neon's free plan on 26 Dec 2026 with an address written as this page gives it: the first Owner made, a project added, a comment from the widget with a picture, all read back the same and all kept across a restart (D-145).

Neon's free plan needs no card and does not end (Neon's own pages, 25 Dec 2026): each project gets 100 hours of computing a month and 1 GB of space. A database nobody uses goes to sleep after 5 minutes and wakes on the next connection.

You need:

- **Pinpoint working on your computer**, from its source code: steps 1 to 3 of the [Quickstart](../adding-to-your-app.md).
- **A browser** for Neon's console.

## 1. Make the account and a project

1. Open <https://console.neon.tech> and sign up (with GitHub, Google or an email address). No card is asked for.
2. Make a project:
   - **Project name:** any name you like, such as `pinpoint`. Only you see it: Pinpoint reads the database's address, which does not hold the project's name.
   - **Postgres version:** keep Neon's default.
   - **Region:** the one closest to where the server runs; today that is your computer. Every query crosses the internet, so closer is faster.
3. Create the project. Neon makes a database called `neondb` and a user who owns it, `neondb_owner`.

If you already made a project to run Pinpoint's tests ([Testing on Neon](../accounts/neon.md)), make a new one for your comments, so the two stay apart.

## 2. Make a database for Pinpoint

Pinpoint wants an empty database of its own: at its first start it makes its tables there.

1. In the project, open **SQL Editor** in the left menu.
2. Run:

   ```
   create database pinpoint;
   ```

## 3. Copy the address

1. On the project's page, choose **Connect**.
2. Under **Database**, choose `pinpoint`.
3. Turn **Connection pooling** off. With pooling on, the address goes through a go-between that shares connections between programs (its host has `-pooler` in it), and Pinpoint keeps one connection for the whole of each change.
4. Copy the address. It looks like this, with your own password and host:

   ```
   postgresql://neondb_owner:<password>@ep-<words>-<numbers>.<region>.aws.neon.tech/pinpoint?sslmode=require&channel_binding=require
   ```

5. Change `sslmode=require` to `sslmode=verify-full`. Both encrypt the connection and check that the database is the one named in the address; with `require`, the server's log shows a security warning from the PostgreSQL library, whose next major version will stop checking for `require`. Leave `channel_binding=require` if it is there: Pinpoint's server does not use it, and it does no harm.

The address holds the password. Keep it in a password manager, never in a file in a repository, a chat or a commit.

## 4. Start the server with it

In `pinpoint-server`, stop the server if it is running (Ctrl+C in its terminal), then start it with the address. Put the address in single quotes: a password may hold characters the terminal would otherwise read as its own. In PowerShell:

```
$env:PINPOINT_DATABASE_URL='postgresql://neondb_owner:<password>@ep-<words>-<numbers>.<region>.aws.neon.tech/pinpoint?sslmode=verify-full&channel_binding=require'
npx pinpoint-server
```

On macOS and Linux:

```
export PINPOINT_DATABASE_URL='postgresql://neondb_owner:<password>@ep-<words>-<numbers>.<region>.aws.neon.tech/pinpoint?sslmode=verify-full&channel_binding=require'
npx pinpoint-server
```

The first start makes Pinpoint's tables, then says which database it reached:

```
Database: PostgreSQL 18.7, tested with Pinpoint.
Pictures: in the folder .../pinpoint-server/pinpoint-data/pictures.
Pinpoint server: http://localhost:3475 (local mode, this machine only).
```

Your version number may differ. The setting lasts as long as that terminal: in a new terminal, set it again before `npx pinpoint-server`. From the source code, start it with `npm run server` in `pinpoint`. With the Docker image instead, set it the same way, then pass it on by name alone, so the terminal hands the value over untouched: `docker run -p 3475:3475 -v pinpoint-data:/data -e PINPOINT_DATABASE_URL pinpoint` ([With Docker](../running.md#with-docker-one-image)).

## 5. Check it works

1. Open `http://localhost:3475/inbox/`. The database is new, so your projects are not in it: comments do not move from one database to another.
2. Add your app's project again, with the **same key** as before (`shop` in the Quickstart). Your app names the project by that key, so it needs no change.
3. Leave a comment from your app, as in the Quickstart's step 13. It shows in the inbox.
4. Stop the server and start it again with the same setting. The comment is still there: it lives in Neon now.
5. In Neon's console, open **Tables** on the `pinpoint` database: Pinpoint's tables are there, `comments` among them.

To go back to the database on your computer, start the server in a new terminal, without the setting. Its comments are where you left them.

## If something goes wrong

When the server cannot use the database, it stops with one line: `Pinpoint: cannot reach the database at <host> (...)`. What is in the brackets is the database's own words, and says which case it is:

| In the brackets | Why | What to do |
|---|---|---|
| `password authentication failed for user ...` | The password in the address is wrong, or was reset | Copy the address again from **Connect**: it holds the current password |
| `database "pinpoint" does not exist` | Step 2 was skipped, or ran in another project | Run `create database pinpoint;` in the SQL Editor of the project the address names |
| `getaddrinfo ENOTFOUND ...` or a timeout | The host is mistyped, or Neon cannot be reached from your network | Copy the address again; check that `https://console.neon.tech` opens |

Two more things you may see:

- **A `SECURITY WARNING` about `sslmode` in the log:** the address still says `sslmode=require`. Change it to `sslmode=verify-full` (step 3).
- **The first page after a pause is slow:** the database was asleep and wakes on the first connection. The next ones are quick.

## Afterwards

- **The project can stay.** It sleeps when unused and costs nothing within the free plan.
- **A leaked password:** in Neon's console, open **Roles**, choose **Reset password** for `neondb_owner`, then copy the new address and start the server with it.
- **For a team,** a server on a hosting service uses the same address: [A hosting service for the server](../running.md#3-a-hosting-service-for-the-server).
