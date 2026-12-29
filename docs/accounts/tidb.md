# Testing Pinpoint on a real TiDB Cloud account

TiDB is a database that speaks MySQL's language with an engine of its own; Pinpoint reaches it through its MySQL store (D-129). TiDB Cloud Starter is TiDB run for you on the internet. It is free with no card (checked on TiDB's own pages, 25 Dec 2026): up to five free instances, each with 5 GiB of space, 50 million "request units" of work a month and up to 400 connections at once. One round of Pinpoint's tests uses a small part of that.

This page makes a free instance, puts its address in the file that stays on your computer, and runs Pinpoint's tests against it.

To keep your own comments or pictures there, rather than run Pinpoint's tests, follow [Your comments on TiDB Cloud](../hosted/tidb.md).

## 1. Make the account and an instance

1. Open <https://tidbcloud.com> and sign up (with Google, GitHub, Microsoft or an email address). No card is asked for.
2. Make a **Starter** instance, the free one. If TiDB Cloud made one for you when you signed up (often called `Cluster0`), use that.
   - **Name:** any name you like, such as `pinpoint-tests`, or keep the one it was given. Pinpoint never uses it: it reads the database's address.
   - **Region:** the one closest to you. Every query crosses the internet, so closer is faster.
3. Wait until the instance says it is available (a minute or so).

Use this instance for Pinpoint's tests only. The tests make databases of their own in it, named `pinpoint_test_...`, and each test file deletes its own when it ends.

## 2. Get the address

1. On the instance's page, choose **Connect**.
2. Keep the connection type **Public**.
3. Choose **Generate Password** (or **Reset Password**) and copy the password at once: TiDB Cloud shows it only this one time.
4. The window shows the **host** (something like `gateway01.<region>.prod.aws.tidbcloud.com`), the **port** (`4000`) and the **user** (a code, a dot and `root`, such as `2abc3DEFgh4.root`).
5. Put them together into one address, with the password in its place:

   ```
   mysql://<user>:<password>@<host>:4000/test
   ```

   For example: `mysql://2abc3DEFgh4.root:<password>@gateway01.eu-central-1.prod.aws.tidbcloud.com:4000/test`.

   If the window offers a ready-made address for Node.js or mysql2 that starts with `mysql://`, that one works too, as it is. The test runner adds what TiDB Cloud needs for a secure (TLS) connection, which it always asks for.

It holds the password, so it is pasted only into the file below: never into a chat, a message or a commit.

## 3. Put it in `.env.accounts`

Open `.env.accounts` in the Pinpoint folder and add a line below the others:

```
TIDB_DATABASE_URL=mysql://<user>:<password>@<host>:4000/test
```

## 4. Run the tests on it

```
npm.cmd run test:account tidb
```

The runner names only the host it is testing (`The store suite on TiDB Cloud Starter, at gateway01....tidbcloud.com:4000`), and runs the same tests as the local TiDB round, two test files at a time and with longer limits. Expect it to take a while, as each query takes the trip to TiDB Cloud and back.

It ends with `The store suite passed on TiDB Cloud Starter.` or `failed`, and the tests that failed are listed above that line.

## Afterwards

- The instance can stay: it costs nothing while it is within the free quota, and it says so in TiDB Cloud's console.
- To stop testing on it, delete the line from `.env.accounts`, or delete the instance in TiDB Cloud's console.
- If the password is ever shown somewhere it should not be, choose **Reset Password** in the Connect window and put the new address into `.env.accounts`.
