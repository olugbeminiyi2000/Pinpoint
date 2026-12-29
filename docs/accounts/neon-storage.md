# Testing Pinpoint's pictures on Neon Object Storage

Pinpoint keeps comments in a database and pictures in a folder or in a bucket (D-137). A bucket is reached through the S3 protocol, which many storage services speak. Neon Object Storage is one of them: file storage inside a Neon project, next to its database.

It is part of Neon's Free plan, which needs no card and has no end date. Neon's own pages give its limits (checked 26 Dec 2026):

- 5 GB of objects a project;
- 5 GB of traffic out of the project a month, shared with the database.

It is offered in four regions: AWS US East (Ohio and N. Virginia), Europe (Frankfurt) and Asia Pacific (Singapore). One round of Pinpoint's tests keeps a few small pictures and deletes them.

This page makes a bucket in the Neon project you already have, makes keys for it, puts them in the file that stays on your computer, and runs Pinpoint's tests with their pictures kept there. The comments stay in the local PostgreSQL (`npm run db:up`), so this round tests the pictures alone.

To keep your own comments or pictures there, rather than run Pinpoint's tests, follow [Your pictures on Neon Object Storage](../hosted/neon-storage.md).

## 1. Make the bucket

1. Open your project in the Neon console (<https://console.neon.tech>), on its main branch (`production`).
2. Open **Object storage** in the left menu.
3. Choose **Create bucket**:
   - **Name:** `pinpoint-test`.
   - **Access:** **private**. Pinpoint shows pictures through the server, so nobody needs to reach the bucket directly. The access level cannot be changed later.

## 2. Make keys for it

1. On the Object storage page, or under **Connect**, then the **Storage** tab, make new credentials that may read and write (`storage:read` and `storage:write`).
2. Neon shows four values, often as lines for a `.env` file:
   - the **access key id** (`AWS_ACCESS_KEY_ID`);
   - the **secret access key** (`AWS_SECRET_ACCESS_KEY`);
   - the **endpoint**, the address of this branch's storage, something like `https://br-...storage...aws.neon.tech` (`AWS_ENDPOINT_URL_S3`);
   - the **region**, such as `us-east-1` (`AWS_REGION`).
3. Copy the secret at once: Neon shows it only this one time.

The secret is a password, so it is pasted only into the file below: never into a chat, a message or a commit.

## 3. Put them in `.env.accounts`

Open `.env.accounts` in the Pinpoint folder and fill in these lines, each after its `=`:

```
NEON_STORAGE_ENDPOINT=https://br-...aws.neon.tech
NEON_STORAGE_REGION=us-east-1
NEON_STORAGE_KEY_ID=<the access key id>
NEON_STORAGE_SECRET=<the secret access key>
NEON_STORAGE_BUCKET=pinpoint-test
```

The bucket line can stay as it is if you named the bucket `pinpoint-test`.

## 4. Run the tests on it

The comments are kept in the local PostgreSQL in this round, so start it first if it is not running:

```
npm.cmd run db:up
npm.cmd run test:account neon-storage
```

The runner names only the storage's host and the bucket, and runs the whole suite with every picture kept in the bucket, each test in a part of its own that it deletes afterwards.

It ends with `The store suite passed on Neon Object Storage (pictures).` or `failed`, and the tests that failed are listed above that line.

## Afterwards

- The bucket can stay. It costs nothing within the Free plan, and the tests leave nothing in it.
- To stop testing on it, delete the lines from `.env.accounts`, or revoke the keys in Neon's console.
- If the secret is ever shown somewhere it should not be, revoke those keys in Neon's console, make new ones, and put them into `.env.accounts`.
