import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { afterAll, describe, expect, inject, it } from "vitest";
import { ADMIN_URL, TEST_DATABASE_PREFIX } from "../../__tests__/test-databases-setup";
import { connect, migrateUp } from "../connect";

const FOLDER = path.resolve(__dirname, "../../../migrations/postgres");
const FILES = fs.readdirSync(FOLDER).filter((f) => f.endsWith(".sql")).sort();
const DRIZZLE_RAN = 12;

const made: string[] = [];

async function emptyDatabase(): Promise<string> {
  const runId = inject("testRunId");
  const name = `${TEST_DATABASE_PREFIX}${runId ? `${runId}_` : ""}${crypto.randomBytes(6).toString("hex")}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();
  made.push(name);
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  return url.toString();
}

async function setUpAsDrizzleDid(url: string, count: number): Promise<void> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query(`create schema drizzle`);
  await client.query(`create table drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)`);
  for (const file of FILES.slice(0, count)) {
    const text = fs.readFileSync(path.join(FOLDER, file), "utf8");
    for (const statement of text.split("--> statement-breakpoint")) if (statement.trim()) await client.query(statement);
    await client.query(`insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, $2)`, [crypto.createHash("sha256").update(text).digest("hex"), Date.now()]);
  }
  await client.end();
}

async function query<T>(url: string, text: string): Promise<T[]> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(text)).rows as T[];
  } finally {
    await client.end();
  }
}

const recorded = (url: string) => query<{ name: string }>(url, `select name from kysely_migration order by name`).then((rows) => rows.map((r) => r.name));
const names = FILES.map((f) => f.replace(/\.sql$/, ""));

afterAll(async () => {
  if (inject("testRunId")) return;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  for (const name of made) await admin.query(`drop database if exists ${name} with (force)`);
  await admin.end();
});

describe("the migrations on Postgres (D-125)", { timeout: 60_000 }, () => {
  it("set up an empty database, and record each one", async () => {
    const url = await emptyDatabase();
    const { db, close } = connect(url, 2);
    try {
      await migrateUp(db);
      await migrateUp(db);
    } finally {
      await close();
    }
    expect(await recorded(url)).toEqual(names);
    const [row] = await query<{ n: number }>(url, `select count(*)::int as n from information_schema.columns where table_name = 'project' and column_name = 'comments_per_day'`);
    expect(row!.n).toBe(1);
  });

  it("take over a database Drizzle set up, keeping what it holds and running nothing again", async () => {
    const url = await emptyDatabase();
    await setUpAsDrizzleDid(url, DRIZZLE_RAN);
    await query(url, `insert into project (key, name) values ('KEPT', 'Kept project')`);
    const { db, close } = connect(url, 2);
    try {
      await migrateUp(db);
    } finally {
      await close();
    }
    expect(await recorded(url)).toEqual(names);
    expect(await query<{ key: string; name: string }>(url, `select key, name from project`)).toEqual([{ key: "KEPT", name: "Kept project" }]);
  });

  it("run only the ones Drizzle never ran", async () => {
    const url = await emptyDatabase();
    await setUpAsDrizzleDid(url, DRIZZLE_RAN - 1);
    const before = await query<{ n: number }>(url, `select count(*)::int as n from information_schema.columns where table_name = 'project' and column_name = 'comments_per_day'`);
    expect(before[0]!.n).toBe(0);
    const { db, close } = connect(url, 2);
    try {
      await migrateUp(db);
    } finally {
      await close();
    }
    const after = await query<{ n: number }>(url, `select count(*)::int as n from information_schema.columns where table_name = 'project' and column_name = 'comments_per_day'`);
    expect(after[0]!.n).toBe(1);
    expect(await recorded(url)).toEqual(names);
  });

  it("number a thread's lines already there in the order they were shown", async () => {
    const url = await emptyDatabase();
    await setUpAsDrizzleDid(url, DRIZZLE_RAN);
    await query(
      url,
      `insert into project (key, name) values ('KEPT', 'Kept project');
       insert into person (email, name) values ('kept@example.com', 'Kept');
       insert into environment (project_id, name) select id, 'production' from project;
       insert into comment (project_id, number, client_id, environment_id, changed, author_id, kind, text, page_url, page_path, page_title, viewport, browser, app_context, anchor, plain_name, tag, code_location, requests, errors, steps)
         select p.id, 1, gen_random_uuid(), e.id, false, a.id, 'bug', 'Kept', 'http://localhost/', '/', 'Kept', '{}', 'test', '{}', '{}', 'Total', 'div', '{}', '[]', '[]', '[]'
         from project p, environment e, person a;
       begin;
       insert into event (comment_id, type, to_status) select id, 'created', 'open' from comment;
       insert into event (comment_id, type, to_status) select id, 'claimed', 'in_progress' from comment;
       insert into event (comment_id, type, to_status) select id, 'fix_linked', 'fixed' from comment;
       insert into event (comment_id, type) select id, 'reply' from comment;
       commit;`,
    );
    const { db, close } = connect(url, 2);
    try {
      await migrateUp(db);
    } finally {
      await close();
    }
    const lines = await query<{ type: string; seq: number; same_time: boolean }>(url, `select type, seq, created_at = min(created_at) over () as same_time from event order by seq`);
    expect(lines).toEqual([
      { type: "created", seq: 1, same_time: true },
      { type: "claimed", seq: 2, same_time: true },
      { type: "fix_linked", seq: 3, same_time: true },
      { type: "reply", seq: 4, same_time: true },
    ]);
  });

  it("give the starting Admin, Developer and Reviewer roles `pass_on`, and no other role", async () => {
    const url = await emptyDatabase();
    await setUpAsDrizzleDid(url, DRIZZLE_RAN);
    await query(
      url,
      `insert into project (key, name) values ('KEPT', 'Kept project');
       insert into role (project_id, key, name, permissions) select id, 'admin', 'Admin', array['view','settings'] from project;
       insert into role (project_id, key, name, permissions) select id, 'developer', 'Builders', array['view','fix'] from project;
       insert into role (project_id, key, name, permissions) select id, 'reviewer', 'Reviewer', array['view','pass_on'] from project;
       insert into role (project_id, key, name, permissions) select id, 'agent', 'Agent', array['view','reply'] from project;
       insert into role (project_id, key, name, permissions) select id, null, 'Designer', array['view'] from project;`,
    );
    const { db, close } = connect(url, 2);
    try {
      await migrateUp(db);
    } finally {
      await close();
    }
    const roles = await query<{ name: string; permissions: string[] }>(url, `select name, permissions from role order by name`);
    expect(roles).toEqual([
      { name: "Admin", permissions: ["view", "settings", "pass_on"] },
      { name: "Agent", permissions: ["view", "reply"] },
      { name: "Builders", permissions: ["view", "fix", "pass_on"] },
      { name: "Designer", permissions: ["view"] },
      { name: "Reviewer", permissions: ["view", "pass_on"] },
    ]);
  });
});
