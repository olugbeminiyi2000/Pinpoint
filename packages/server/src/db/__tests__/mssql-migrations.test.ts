// The SQL Server migrations' data changes, on a real SQL Server (the mssql store round). The roles
// every project started with that pass comments on get `pass_on` (0003, D-155); a role a project
// made itself, or one for keys, is left as it was, a role that already holds it does not hold it
// twice, and the change runs on a database kept at SQL Server 2014's level, which has no OPENJSON,
// so such a database reaches the start check's plain refusal (D-160).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { MSSQL_ADMIN_URL } from "../../__tests__/mssql-under-test";
import { storeKind } from "../../__tests__/store-under-test";
import { TEST_DATABASE_PREFIX } from "../../__tests__/test-databases-setup";
import { migrateUp } from "../connect";
import { connectMssql } from "../mssql";

const MAKES_A_DATABASE = 120_000;
const later: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const undo of later.reverse()) await undo();
});

// The statement in 0003 that gives the roles `pass_on`: the file's last one.
function passOnStatement(): string {
  const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "migrations", "mssql", "0003_passing_on.sql");
  const statements = fs.readFileSync(file, "utf8").split("--> statement-breakpoint");
  return (statements.at(-1) ?? "").trim();
}

describe.runIf(storeKind() === "mssql")("the migrations on SQL Server (D-155, D-160)", () => {
  it("give the starting Admin, Developer and Reviewer roles `pass_on` once, and no other role, even at SQL Server 2014's level", async () => {
    const name = `${TEST_DATABASE_PREFIX}mssql_${crypto.randomBytes(6).toString("hex")}`;
    const admin = connectMssql(MSSQL_ADMIN_URL, 1);
    await sql`create database ${sql.id(name)}`.execute(admin.db);
    const url = new URL(MSSQL_ADMIN_URL);
    url.pathname = `/${name}`;
    const connection = connectMssql(url.toString(), 2);
    later.push(async () => {
      await connection.close();
      await sql`alter database ${sql.id(name)} set single_user with rollback immediate`.execute(admin.db);
      await sql`drop database if exists ${sql.id(name)}`.execute(admin.db);
      await admin.close();
    });
    const db = connection.db;
    await migrateUp(db, "mssql");
    await sql`alter database ${sql.id(name)} set compatibility_level = 120`.execute(admin.db);
    await sql`insert into [project] ([key], [name]) values (N'KEPT', N'Kept project')`.execute(db);
    await sql`insert into [project] ([key], [name]) values (N'NEW', N'Newer project')`.execute(db);
    await sql.raw(
      `insert into [role] ([project_id], [key], [name], [permissions]) select [id], N'admin', N'Admin', N'["view","settings"]' from [project] where [key] = N'KEPT';
       insert into [role] ([project_id], [key], [name], [permissions]) select [id], N'developer', N'Builders', N'["view","fix"]' from [project] where [key] = N'KEPT';
       insert into [role] ([project_id], [key], [name], [permissions]) select [id], N'reviewer', N'Reviewer', N'["view","pass_on"]' from [project] where [key] = N'KEPT';
       insert into [role] ([project_id], [key], [name], [permissions]) select [id], N'reviewer', N'Reviewer', N'["view"]' from [project] where [key] = N'NEW';
       insert into [role] ([project_id], [key], [name], [permissions]) select [id], N'agent', N'Agent', N'["view","reply"]' from [project] where [key] = N'KEPT';
       insert into [role] ([project_id], [key], [name], [permissions]) select [id], null, N'Designer', N'["view"]' from [project] where [key] = N'KEPT';`,
    ).execute(db);

    // Run twice: the second run, like a role that already held it, adds nothing.
    await sql.raw(passOnStatement()).execute(db);
    await sql.raw(passOnStatement()).execute(db);

    const roles = await sql<{ name: string; permissions: string[] }>`select [role].[name], [permissions] from [role] join [project] on [project].[id] = [role].[project_id] order by [project].[key], [role].[name]`.execute(db);
    expect(roles.rows).toEqual([
      { name: "Admin", permissions: ["view", "settings", "pass_on"] },
      { name: "Agent", permissions: ["view", "reply"] },
      { name: "Builders", permissions: ["view", "fix", "pass_on"] },
      { name: "Designer", permissions: ["view"] },
      { name: "Reviewer", permissions: ["view", "pass_on"] },
      { name: "Reviewer", permissions: ["view", "pass_on"] },
    ]);
  }, MAKES_A_DATABASE);
});
