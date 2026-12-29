# Layer 6: storage

Last updated: 26 Dec 2026, M3 steps 11 to 15 (the SQL store on Kysely, D-125 to D-132; MongoDB, D-133; one setting chooses the database, D-134 and D-135; pictures in a folder or a bucket, D-137; real accounts, D-138). Design: [design.md](../design.md) sections 9.2, 9.4 and 10; decisions D-023, D-076, D-125 to D-138.

## 1. What it does

Storage keeps everything the server holds, in two places that whoever runs Pinpoint chooses separately:

- **A database** keeps the records: projects, people, roles, keys, comments, their threads, builds and the record of changes. Pinpoint runs on six databases.
- **A picture store** keeps the pictures that come with comments: a folder on the server's disk, or a bucket in an online file store.

## 2. Why it exists

A team that runs Pinpoint usually runs a database and a file store already, or has a favourite service for each. Pinpoint fits what they have, instead of asking them to run one more thing it chose for them.

Records and pictures are kept apart because they are different things. Records are small, many and searched, which a database does well. Pictures are a few hundred kilobytes each, written once and read whole, which a database does badly and a file store does cheaply.

## 3. Where it sits

- **In:** the server (layer 5) is the only program that reads or writes storage. Everything goes through two interfaces: `Store` for the records (`packages/server/src/store/store.ts`) and `PictureStorage` for pictures (`packages/server/src/pictures/picture-storage.ts`).
- **Out:** nothing reaches storage from outside. The widget, the inbox, the command line and agents all ask the server, which checks who they are first.

## 4. How it works, step by step

### The database

- **One setting chooses it:** `PINPOINT_DATABASE_URL`, the database's address (its connection string). The server reads which database it is from how the address starts:

  | The address starts with | Database |
  |---|---|
  | `postgres://` or `postgresql://` | PostgreSQL |
  | `mysql://` | MySQL, and TiDB |
  | `mssql://` or `sqlserver://` | SQL Server |
  | `mongodb://` or `mongodb+srv://` | MongoDB |
  | `sqlite:` and a file, such as `sqlite:./pinpoint.db` | SQLite (a whole database in one file; no server) |

  The address holds the host, port, user, password and database name, and the host's settings, such as whether the connection must be encrypted.

- **An empty database of its own.** Pinpoint's tables have plain names such as `project`, `person` and `comment`, so it needs a database no other app uses. A new SQLite file, or a new empty database on any server.

- **At start, before taking any request,** the server:
  1. connects, and asks the database which program and version it is;
  2. refuses a version too old for what the store uses;
  3. sets up its tables (SQL) or collections (MongoDB) on an empty database, or brings older ones up to date ("migrations"). Two servers starting at once take turns, through a lock;
  4. refuses data a later version of Pinpoint set up, rather than misread it;
  5. tries, on its own tables, inside changes it then cancels, everything the store relies on: a cancelled change leaves nothing, foreign keys are kept, one change waits for another on the same row, unique rules hold. Then it says one line:

  ```
  Database: PostgreSQL 17.2, tested with Pinpoint.
  ```

  or refuses to start, naming what is missing:

  ```
  Pinpoint cannot start on SQL Server 16.0: it does not do what Pinpoint relies on to keep comments safe.
    - reading: a read waited for a change still going on to the same row.
  ```

- **One store for the SQL databases, one for MongoDB.** PostgreSQL, SQLite, MySQL, TiDB and SQL Server share one store written once with a query builder (Kysely); each database's own way of writing SQL (its dialect) is kept in a small "accent". MongoDB has no tables, so it has a store of its own that keeps the same records as documents.

- **A hosted database is the same program.** Neon is PostgreSQL run for you; Atlas is MongoDB run for you. Pinpoint reaches it with its address as it reaches a copy on your own computer. What a hosted service adds is at the edges: an encrypted connection, fewer connections at once, sleeping when idle, and sometimes **connection pooling**. A pooler sits between programs and the database and shares a few connections among many programs, handing each one a connection for a single query. Pinpoint holds one connection for the whole of a change, its locks included, so it needs the direct address: on Neon, turn "Connection pooling" off and copy the address again.

### Pictures

- **A folder** (the default): pictures are files on the server's own disk, in `PINPOINT_PICTURE_DIR`. Nothing else to set up. It suits one server whose disk is kept; a host that gives each start a fresh disk loses them, so use a bucket there.
- **A bucket**: an online file store, where each file (an "object") is kept under a name (a "key"). Most file stores are reached through one protocol, **S3**: requests over HTTPS, signed with two keys, that Amazon made for its own store and others copied. So one way of talking reaches Amazon S3, Cloudflare R2, Backblaze B2, DigitalOcean Spaces, Google Cloud Storage (through its S3-compatible access), Neon Object Storage, and MinIO on your own machine. The setting is `PINPOINT_PICTURE_BUCKET=s3://<bucket>/<part>/`, with the store's own settings under the names Amazon's tools use (section 8). The stores copy S3 to different depths: Amazon's library adds a checksum to every upload by default since early 2025, which some refuse, so for a store reached by its own address Pinpoint sends checksums only where S3 requires them (D-142).
- **Pictures go through the server**, both ways. The widget sends a picture to the server, which checks it is a WebP picture of the size announced and saves it; the inbox asks the server, which reads it and sends it on. The bucket stays private: nobody but the server has its keys, and nobody can list it.
- **Each picture's key** is `<project>/<number>/<id>.webp`, under the part of the bucket Pinpoint was given. A picture is never overwritten: a second one with the same key keeps the first.
- **At start**, the server writes a small test file in the folder or bucket, reads it back and deletes it, and says where pictures go:

  ```
  Pictures: in the bucket "team-pictures", under pinpoint/ at r2.cloudflarestorage.com.
  ```

  or refuses to start, saying what is wrong in plain words: no bucket of that name, keys it refused, or a store it cannot reach.

## 5. A worked example

A team keeps comments on Neon and pictures in Cloudflare R2. Their server's settings:

```
PINPOINT_DATABASE_URL=postgresql://pinpoint:<password>@ep-quiet-sky-123456.us-east-2.aws.neon.tech/pinpoint?sslmode=verify-full
PINPOINT_PICTURE_BUCKET=s3://team-pictures/pinpoint/
AWS_ENDPOINT_URL_S3=https://<account>.r2.cloudflarestorage.com
AWS_REGION=auto
AWS_ACCESS_KEY_ID=<key id>
AWS_SECRET_ACCESS_KEY=<secret>
```

At its first start the server sets up its tables on the empty Neon database, checks it, checks the bucket, and says:

```
Database: PostgreSQL 17.5, tested with Pinpoint.
Pictures: in the bucket "team-pictures", under pinpoint/ at <account>.r2.cloudflarestorage.com.
Pinpoint server: https://pinpoint.example.com (team mode, listening on 0.0.0.0).
```

A reviewer's comment then becomes rows in Neon, and its two pictures become `pinpoint/shop/12/<id>.webp` objects in R2.

## 6. What exists today

- **The six databases,** each tested by the same shared tests (373 of them, run against the API as the widget, inbox, command line and agents use it) on a local copy in Docker, or a file for SQLite:

  | Group | Databases |
  |---|---|
  | **Tested** | PostgreSQL 13 and later, SQLite 3.33 and later, MySQL 8.0.13 and later, SQL Server 2016 (13.0) and later with `READ_COMMITTED_SNAPSHOT` on, MongoDB 4.2 and later on a replica set |
  | **Tested look-alike** | TiDB v8.5 and later: it speaks MySQL's language with an engine of its own, so it has its own round |
  | **Not tested, checked at start** | any other database speaking one of those languages: MariaDB, CockroachDB, YugabyteDB, Aurora MySQL, Vitess, Azure SQL, Babelfish, FerretDB, Amazon DocumentDB, Azure Cosmos DB, ... The server tries what the store relies on and starts only if all of it works |

  A hosted copy of a tested database (Neon, Supabase or Amazon RDS for PostgreSQL; any hosted MySQL; Amazon RDS for SQL Server; MongoDB Atlas) is the same database. MongoDB does transactions only on a replica set: Atlas always runs one, and a MongoDB of your own is started as a replica set of one (`docker/docker-compose.yml` shows how). SQL Server needs `alter database [name] set read_committed_snapshot on`; the server says so at start when it is off.

- **Both picture stores,** tested by the same shared tests: a folder, and a bucket on MinIO.

- **Run on real hosted accounts,** each on a free plan that needs no card (26 Dec 2026), with the whole suite:

  | Service | For | Result |
  |---|---|---|
  | Neon | PostgreSQL | passed (its direct address, pooling off) |
  | TiDB Cloud Starter | TiDB | passed |
  | MongoDB Atlas, free cluster | MongoDB | passed |
  | Neon Object Storage | pictures in a bucket | passed |

  Real MySQL has no roomy free plan (5 connections at most); SQL Server's hosted plans need a card. Both are the same programs as their tested local copies.

- **Free to try without a card** (checked 24 to 26 Dec 2026): Neon (PostgreSQL, and Object Storage, 5 GB); TiDB Cloud Starter (5 GiB); MongoDB Atlas's free cluster (0.5 GB); SQL Server's Developer edition on your own computer (Docker); SQLite needs nothing.

- **Not yet:** other kinds of database with no SQL (Firestore, Couchbase Capella, DynamoDB, Cosmos DB's own API) are kept for later (D-136).

Setting each one up on a hosted service, with which ones were run on a real account, is in [Running your own Pinpoint](running.md#on-hosted-services).

## 7. How it connects

- **Before it:** the server (layer 5) calls the `Store` and `PictureStorage` interfaces, and never a database or bucket directly.
- **After it:** nothing. Storage answers only the server.

## 8. How to change or replace it

- **Choose a database:** set `PINPOINT_DATABASE_URL` to its address (section 4). Unset, the server uses the Docker PostgreSQL that `npm run db:up` starts, on port 5434.
- **Choose where pictures go:** set nothing for the folder `packages/server/.data/pictures`, or `PINPOINT_PICTURE_DIR` for another folder. For a bucket:

  | Setting | What it holds |
  |---|---|
  | `PINPOINT_PICTURE_BUCKET` | `s3://`, the bucket's name, and a part of it if wanted: `s3://team-pictures/pinpoint/` |
  | `AWS_ENDPOINT_URL_S3` | the store's address, for any store but Amazon S3: `https://<account>.r2.cloudflarestorage.com` |
  | `AWS_REGION` | the bucket's region; `auto` for R2; `us-east-1` when unset |
  | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | the keys, which need to read, write and delete in the bucket |

  The bucket must exist; the server does not make it.

- **Add another SQL database:** write its accent (its dialect: how it limits rows, locks a row, says "add unless it is there") in `packages/server/src/store/sql-accent.ts` and its connection in `packages/server/src/db/`, and point the shared tests at a local copy with `PINPOINT_TEST_STORE`. The tests that fail show what the store asks of it that it does differently.
- **Add another kind of database:** write a store of its own that keeps the `Store` interface, as MongoDB's does (`packages/server/src/store/mongo-store.ts`), and its own start check.
- **Add another picture store:** keep the `PictureStorage` interface, three calls: `save(key, bytes)` (keeping the first when the key is taken), `read(key)` and `remove(key)`. `packages/server/src/pictures/__tests__/pictures.test.ts` says what every picture store must do.
- **How a database gets on the tested list:**
  1. its own round of the whole shared suite on a local copy (`npm run test:stores` runs every round, one after another);
  2. its start check names it and finds nothing missing;
  3. where a hosted plan is free with no card, the suite runs once on a real account: `npm run test:account <service>` reads the login from `.env.accounts`, a file git ignores and that never leaves the computer. Each service's how-to is in `docs/accounts/` (Neon, TiDB Cloud, MongoDB Atlas, Neon Object Storage).

## 9. Ideas behind it

- [L-018: Transactions and locks: two comments at the same moment](../learning-log.md#l-018-transactions-and-locks-two-comments-at-the-same-moment)
- [L-054: One set of tests for every database](../learning-log.md#l-054-one-set-of-tests-for-every-database)
- [L-055: One way of writing queries for every SQL database](../learning-log.md#l-055-one-way-of-writing-queries-for-every-sql-database)
- [L-056: SQLite, a whole database in one file](../learning-log.md#l-056-sqlite-a-whole-database-in-one-file)
- [L-057: MySQL, and writing a store every database can run](../learning-log.md#l-057-mysql-and-writing-a-store-every-database-can-run)
- [L-058: What makes two databases different: language, engine, storage](../learning-log.md#l-058-what-makes-two-databases-different-language-engine-storage)
- [L-059: Testing a look-alike: what the TiDB round found](../learning-log.md#l-059-testing-a-look-alike-what-the-tidb-round-found)
- [L-060: Trying instead of trusting: a database checked at start](../learning-log.md#l-060-trying-instead-of-trusting-a-database-checked-at-start)
- [L-061: A stricter engine: what SQL Server asked of the store](../learning-log.md#l-061-a-stricter-engine-what-sql-server-asked-of-the-store)
- [L-062: No tables and no waiting: what MongoDB asked of the store](../learning-log.md#l-062-no-tables-and-no-waiting-what-mongodb-asked-of-the-store)
