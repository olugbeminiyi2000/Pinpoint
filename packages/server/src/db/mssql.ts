// SQL Server through Kysely (D-131), with the tedious driver and the tarn pool. Kysely writes most
// queries in SQL Server's words by itself; two things it leaves to the code using it, and they are
// added here, so the store is written once:
//   - "the first n rows" (limit) is said "top(n)" on SQL Server, after "select";
//   - "lock these rows for this transaction" (for update) is a hint after each table instead:
//     "with (updlock, rowlock)", and "nowait" goes inside it.
//
// Values are changed on the way in and out, here and nowhere else, so the store sees the same values
// as on Postgres:
//   in:  a time is sent whole, to the millisecond (Kysely's own choice keeps only 1/300 of a
//        second); a list is sent as JSON text, as SQL Server keeps lists and documents as text.
//   out: each column known to hold a JSON document or list is read back into one; big whole
//        numbers, which tedious gives as text, become numbers (Pinpoint's never pass 2^53).
// Times are kept and read in UTC (`useUTC`), and true and false come back as true and false.
import { Kysely, MssqlDialect, MssqlQueryCompiler, sql, AliasNode, IdentifierNode, SchemableIdentifierNode, TableNode, TopNode, ValueNode, type FromNode, type JoinNode, type OperationNode, type SelectModifierNode, type SelectQueryNode } from "kysely";
import * as Tarn from "tarn";
import * as Tedious from "tedious";
import type { Database } from "./tables";

export type MssqlConnection = { db: Kysely<Database>; close: () => Promise<void> };

// Column names (as the store reads them, names given with "as" included) holding JSON text.
const DOCUMENTS = new Set(["viewport", "app_context", "anchor", "code_location", "requests", "errors", "steps", "elements", "allowed_origins", "shared_folders", "page_names", "permissions", "role_permissions", "no_root"]);

type Column = { value: unknown; metadata: { colName: string; type: { name: string } } };
type RowListener = (columns: Column[]) => void;

function columnOut(column: Column): Column {
  const { value, metadata } = column;
  if (typeof value !== "string") return column;
  if (metadata.type.name === "BigInt") return { ...column, value: Number(value) };
  if (DOCUMENTS.has(metadata.colName)) return { ...column, value: JSON.parse(value) };
  return column;
}

// tedious's request, with each value changed on its way in and each row on its way out.
class PinpointRequest extends Tedious.Request {
  readonly #wrapped = new Map<RowListener, RowListener>();

  override addParameter(name: string, type: Parameters<Tedious.Request["addParameter"]>[1], value?: unknown, options?: Parameters<Tedious.Request["addParameter"]>[3]): void {
    if (value instanceof Date) return super.addParameter(name, Tedious.TYPES.DateTime2, value, { ...options, scale: 3 });
    if (Array.isArray(value)) return super.addParameter(name, Tedious.TYPES.NVarChar, JSON.stringify(value), options);
    return super.addParameter(name, type, value, options);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tedious's own listener types
  override on(event: string, listener: (...args: any[]) => void): this {
    if (event !== "row") return super.on(event as never, listener);
    const wrapped: RowListener = (columns) => (listener as RowListener)(columns.map(columnOut));
    this.#wrapped.set(listener as RowListener, wrapped);
    return super.on("row", wrapped as never);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tedious's own listener types
  override off(event: string, listener: (...args: any[]) => void): this {
    if (event !== "row") return super.off(event as never, listener);
    const wrapped = this.#wrapped.get(listener as RowListener);
    this.#wrapped.delete(listener as RowListener);
    return super.off("row", (wrapped ?? listener) as never);
  }
}

// ---------- The query writer ----------

type Hint = { words: string; of: string[] | null };

const nameOf = (node: OperationNode): string | null => {
  if (TableNode.is(node)) return node.table.identifier.name;
  if (SchemableIdentifierNode.is(node)) return node.identifier.name;
  if (IdentifierNode.is(node)) return node.name;
  return null;
};

// The table a from or join names, and the short name given to it: null for anything else (a query
// inside brackets, say), which takes no hint.
function tableIn(node: OperationNode): { table: string; alias: string | null } | null {
  if (TableNode.is(node)) return { table: node.table.identifier.name, alias: null };
  if (AliasNode.is(node) && TableNode.is(node.node)) return { table: node.node.table.identifier.name, alias: nameOf(node.alias) };
  return null;
}

class PinpointMssqlCompiler extends MssqlQueryCompiler {
  // The lock hint of the select being written, for its own tables only: a select inside it has its own.
  #hint: Hint | undefined;

  protected override visitSelectQuery(node: SelectQueryNode): void {
    const modifiers = node.endModifiers ?? [];
    const isLock = (m: SelectModifierNode) => m.modifier === "ForUpdate" || m.modifier === "NoWait";
    const forUpdate = modifiers.find((m) => m.modifier === "ForUpdate");
    const noWait = modifiers.some((m) => m.modifier === "NoWait");
    let written: SelectQueryNode = node;
    if (forUpdate || noWait) {
      if (!forUpdate) throw new Error("Pinpoint: SQL Server takes nowait only with a lock (for update).");
      const rest = modifiers.filter((m) => !isLock(m));
      written = { ...written, endModifiers: rest.length > 0 ? rest : undefined };
    }
    if (node.limit && !node.offset) {
      const n = ValueNode.is(node.limit.limit) ? node.limit.limit.value : undefined;
      if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) throw new Error("Pinpoint: SQL Server takes a whole number of rows (top) only.");
      written = { ...written, limit: undefined, top: TopNode.create(n) };
    }
    const outer = this.#hint;
    this.#hint = forUpdate
      ? { words: noWait ? "with (updlock, rowlock, nowait)" : "with (updlock, rowlock)", of: forUpdate.of ? forUpdate.of.map((o) => nameOf(o) ?? "") : null }
      : undefined;
    try {
      super.visitSelectQuery(written);
    } finally {
      this.#hint = outer;
    }
  }

  // Each table after "from" takes the hint when the lock names it, or names none.
  protected override visitFrom(node: FromNode): void {
    this.append("from ");
    node.froms.forEach((from, i) => {
      if (i > 0) this.append(", ");
      this.visitNode(from);
      this.#appendHint(from);
    });
  }

  protected override visitJoin(node: JoinNode): void {
    // Written as the default writer does, with the hint put in after the table and before "on".
    this.append(`${JOIN_WORDS[node.joinType] ?? node.joinType} `);
    this.visitNode(node.table);
    this.#appendHint(node.table);
    if (node.on) {
      this.append(" ");
      this.visitNode(node.on);
    }
  }

  #appendHint(node: OperationNode): void {
    const hint = this.#hint;
    const found = tableIn(node);
    if (!hint || !found) return;
    if (hint.of && !hint.of.includes(found.table) && !(found.alias && hint.of.includes(found.alias))) return;
    this.append(` ${hint.words}`);
  }
}

// The words of each kind of join, as Kysely's own writer has them.
const JOIN_WORDS: Record<string, string> = {
  InnerJoin: "inner join",
  LeftJoin: "left join",
  RightJoin: "right join",
  FullJoin: "full join",
  CrossJoin: "cross join",
  LateralInnerJoin: "inner join lateral",
  LateralLeftJoin: "left join lateral",
  LateralCrossJoin: "cross join lateral",
  OuterApply: "outer apply",
  CrossApply: "cross apply",
  Using: "using",
};

class PinpointMssqlDialect extends MssqlDialect {
  override createQueryCompiler() {
    return new PinpointMssqlCompiler();
  }
}

// ---------- The connection ----------

// mssql://user:password@host:port/database. A database on this computer is reached without checking
// its certificate (a local test copy has none signed); one elsewhere must have a certificate this
// computer trusts, unless the address says ?trustServerCertificate=true.
function configFrom(url: string): Tedious.ConnectionConfiguration {
  const u = new URL(url);
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);
  return {
    server: u.hostname.replace(/^\[|\]$/g, ""),
    authentication: { type: "default", options: { userName: decodeURIComponent(u.username), password: decodeURIComponent(u.password) } },
    options: {
      port: u.port ? Number(u.port) : 1433,
      database: decodeURIComponent(u.pathname.slice(1)) || undefined,
      encrypt: true,
      trustServerCertificate: local || u.searchParams.get("trustServerCertificate") === "true",
      // The name the certificate is checked against: a bare address is not a name (RFC 6066).
      ...(/^[\d.]+$|:/.test(u.hostname) ? { serverName: "localhost" } : {}),
      useUTC: true,
      // A query waits as long as it must, as on Postgres (a row another change holds, say).
      requestTimeout: 0,
      connectTimeout: 15_000,
      // A failed statement inside a transaction leaves the transaction going, as the store expects
      // when it adds a row "unless it is there" (sql-store.ts, addUnlessThere).
      abortTransactionOnError: false,
    },
  };
}

export function connectMssql(url: string, max = 10): MssqlConnection {
  const config = configFrom(url);
  const db = new Kysely<Database>({
    dialect: new PinpointMssqlDialect({
      tarn: { ...Tarn, options: { min: 0, max } },
      tedious: {
        ...Tedious,
        Request: PinpointRequest,
        connectionFactory: () => new Tedious.Connection(config),
      },
    }),
  });
  return { db, close: () => db.destroy() };
}

// Whether readers see what others had saved when they began, instead of waiting for changes still
// going (READ_COMMITTED_SNAPSHOT), as on Postgres. SQL Server's own default is off; Azure SQL's is on.
export async function readsWithoutWaiting(db: Kysely<Database>): Promise<boolean> {
  const { rows } = await sql<{ on: boolean | number }>`select is_read_committed_snapshot_on as [on] from sys.databases where name = db_name()`.execute(db);
  return rows[0]?.on === true || Number(rows[0]?.on) === 1;
}
