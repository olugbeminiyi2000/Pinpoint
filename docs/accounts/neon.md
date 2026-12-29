# Testing Pinpoint on a real Neon account

Neon runs PostgreSQL for you on the internet. Its free plan needs no card and does not end (checked on Neon's own pages, 25 Dec 2026): each project gets 100 hours of computing a month and 1 GB of space, and a database that nobody uses goes to sleep after 5 minutes and wakes on the next connection. One round of Pinpoint's tests uses a few minutes of that.

This page makes a free Neon project, puts its address in a file that stays on your computer, and runs Pinpoint's tests against it.

To keep your own comments or pictures there, rather than run Pinpoint's tests, follow [Your comments on Neon](../hosted/neon.md).

## 1. Make the account and a project

1. Open <https://console.neon.tech> and sign up (with GitHub, Google or an email address). No card is asked for.
2. When Neon asks for your first project:
   - **Project name:** any name you like, such as `pinpoint-tests`. Only you see it, in Neon's own pages: Pinpoint reads the database's address, which does not hold the project's name.
   - **Postgres version:** leave Neon's default, 18 for new projects. Pinpoint passed on Neon's 18.7 (D-145); 17, which its tests run locally, works too.
   - **Region:** the one closest to you. Every query crosses the internet, so closer is faster.
3. Create the project. Neon makes a database called `neondb` and a user who owns it.

Use this project for Pinpoint's tests only. The tests make databases of their own in it, named `pinpoint_test_...`, and delete them when they end.

## 2. Copy the direct address

1. On the project's page, choose **Connect**.
2. Turn **Connection pooling** off. The address with pooling on goes through a go-between (its host has `-pooler` in it) that shares connections between programs, and Pinpoint's store needs one connection kept for the whole of each change. The test runner refuses that address and says so.
3. Copy the address. It looks like this, with your own user, password and host:

   ```
   postgresql://neondb_owner:<password>@ep-<words>-<numbers>.<region>.aws.neon.tech/neondb?sslmode=require
   ```

   It holds the password, so it is pasted only into the file below: never into a chat, a message or a commit.

## 3. Put it in `.env.accounts`

In the Pinpoint folder (the one with `package.json` at its top), make a file called `.env.accounts`, or open it if it is there, and add one line:

```
NEON_DATABASE_URL=postgresql://neondb_owner:<password>@ep-....aws.neon.tech/neondb?sslmode=require
```

`.env.accounts` is listed in `.gitignore`, so git never takes it into a commit. Each service Pinpoint is tested on adds its own line to the same file.

## 4. Run the tests on it

```
npm.cmd run test:account neon
```

The runner reads the line, names only the host it is testing (`The store suite on Neon (PostgreSQL), at ep-....aws.neon.tech`), and runs the same tests that run on the local PostgreSQL. It runs two test files at a time, as the free plan allows about 105 connections at once, and gives each test longer, as each query takes the trip to Neon and back. Expect it to take several minutes.

It ends with `The store suite passed on Neon (PostgreSQL).` or `failed`, and the tests that failed are listed above that line.

## Afterwards

- The project can stay: it sleeps when unused and costs nothing.
- To stop testing on it, delete the line from `.env.accounts`, or delete the project in Neon's console.
- If the password is ever shown somewhere it should not be, reset it in Neon (**Roles**, then **Reset password**) and copy the new address into `.env.accounts`.
