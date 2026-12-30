# Your pictures on Neon Object Storage

Every comment carries pictures: a close-up of what was chosen and the whole screen. Pinpoint keeps them in a folder or in a bucket, a store for files reached over the internet in the S3 language, which many storage services speak. Neon Object Storage is one of them: file storage inside a Neon project, beside its database. This page moves your Pinpoint server's pictures there. The server keeps running on your computer as before; only where it keeps pictures changes, and your app's side of Pinpoint does not change at all ([the two sides](../running.md#the-two-sides)). It works with comments in any database, on your computer or hosted.

**Label: run on a real account.** On 26 Dec 2026 the Pinpoint server ran with its pictures in Neon Object Storage, set as this page sets them: a comment from the widget with a picture, the picture read back the same, and kept across a restart (D-145).

It is part of Neon's free plan, which needs no card and does not end (Neon's own pages, 26 Dec 2026): 5 GB of files a project, and 5 GB of traffic out of the project a month, shared with the database. It is offered in four regions: AWS US East (Ohio and N. Virginia), Europe (Frankfurt) and Asia Pacific (Singapore). A project in another region has no object storage.

You need:

- **Pinpoint working on your computer**, from its source code: steps 1 to 3 of the [Quickstart](../adding-to-your-app.md).
- **Node.js 22 or later.** Pinpoint reaches buckets through Amazon's S3 library, whose versions from January 2027 need Node.js 22. The Docker image has Node.js 24 already.
- **A Neon project** in one of the four regions. If your comments are on Neon ([Your comments on Neon](neon.md)), use that project.

## 1. Make the bucket

1. Open your project in Neon's console (<https://console.neon.tech>), on its main branch (`production`).
2. Open **Object storage** in the left menu.
3. Choose **Create bucket**:
   - **Name:** `pinpoint-pictures`, or any name you like; step 3 uses it.
   - **Access:** **private**. Pinpoint shows pictures through its server, which checks who is asking, so nobody needs to reach the bucket directly. The access cannot be changed later.

## 2. Make keys for it

1. On the Object storage page, or under **Connect**, then the **Storage** tab, make new credentials that may read and write (`storage:read` and `storage:write`).
2. Neon shows four values:
   - the **access key id**;
   - the **secret access key**;
   - the **endpoint**, the address of this branch's storage, something like `https://br-...aws.neon.tech`;
   - the **region**, such as `us-east-1`.
3. Copy the secret at once: Neon shows it only this one time.

The secret is a password. Keep it in a password manager, never in a file in a repository, a chat or a commit.

## 3. Start the server with it

Pinpoint takes five settings for a bucket. Four of them use Amazon's names, as every program that speaks S3 does, whichever service holds the bucket:

| Setting | Holds |
|---|---|
| `PINPOINT_PICTURE_BUCKET` | `s3://` and the bucket's name: `s3://pinpoint-pictures` |
| `AWS_ENDPOINT_URL_S3` | the endpoint |
| `AWS_REGION` | the region |
| `AWS_ACCESS_KEY_ID` | the access key id |
| `AWS_SECRET_ACCESS_KEY` | the secret access key |

In `pinpoint-server`, stop the server if it is running (Ctrl+C in its terminal). Set the five, with your own values, in the same terminal as the database's address if your comments are hosted too. In PowerShell:

```
$env:PINPOINT_PICTURE_BUCKET='s3://pinpoint-pictures'
$env:AWS_ENDPOINT_URL_S3='<the endpoint>'
$env:AWS_REGION='<the region>'
$env:AWS_ACCESS_KEY_ID='<the access key id>'
$env:AWS_SECRET_ACCESS_KEY='<the secret access key>'
npx pinpoint-server
```

On macOS and Linux:

```
export PINPOINT_PICTURE_BUCKET='s3://pinpoint-pictures'
export AWS_ENDPOINT_URL_S3='<the endpoint>'
export AWS_REGION='<the region>'
export AWS_ACCESS_KEY_ID='<the access key id>'
export AWS_SECRET_ACCESS_KEY='<the secret access key>'
npx pinpoint-server
```

At start, Pinpoint writes a small test file in the bucket, reads it back and deletes it, then says where pictures go:

```
Pictures: in the bucket "pinpoint-pictures" at br-....aws.neon.tech.
```

The settings last as long as that terminal: in a new terminal, set them again before `npx pinpoint-server`. From the source code, start it with `npm run server` in `pinpoint`. With the Docker image instead, set them the same way, then pass each on by name alone: `docker run -p 3475:3475 -v pinpoint-data:/data -e PINPOINT_PICTURE_BUCKET -e AWS_ENDPOINT_URL_S3 -e AWS_REGION -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY pinpoint` ([With Docker](../running.md#with-docker-one-image)).

## 4. Check it works

1. Leave a comment from your app, as in the Quickstart's step 13.
2. Open it in the inbox: its close-up and whole screen show.
3. In Neon's console, open the bucket under **Object storage**: the pictures are there.

Pictures already taken stay in the folder they were kept in: they do not move to the bucket. A comment made before the change shows its pictures again when the server runs with the folder.

## If something goes wrong

When the server cannot use the bucket, it stops with a line that starts `Pinpoint cannot keep pictures in the bucket "pinpoint-pictures" at ...:` and says why:

| It says | Why | What to do |
|---|---|---|
| `there is no bucket of that name there` | The name in `PINPOINT_PICTURE_BUCKET` differs from the bucket's, or the endpoint is another branch's | Check the name, and copy the endpoint again |
| `it refused Pinpoint's keys` | The key id or the secret is wrong, or the keys cannot write | Make new credentials with read and write (step 2) |
| `no keys were found` | `AWS_ACCESS_KEY_ID` or `AWS_SECRET_ACCESS_KEY` is not set in this terminal | Set both, in the same terminal as `npx pinpoint-server` |
| `it cannot be reached` | The endpoint is mistyped | Copy it again from Neon |

## Afterwards

- **The bucket can stay.** It costs nothing within the free plan.
- **A leaked secret:** revoke those credentials in Neon's console, make new ones, and start the server with them.
- **For a team,** a server on a hosting service uses the same five settings: [A hosting service for the server](../running.md#3-a-hosting-service-for-the-server).
