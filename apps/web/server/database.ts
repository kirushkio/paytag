import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import postgres from "postgres";

export type Query = <T extends object = Record<string, unknown>>(text: string, args?: string[]) => Promise<T[]>;
export type Database = {
  query: Query;
  atomic: <T>(work: (query: Query) => Promise<T>) => Promise<T>;
  close: () => Promise<void>;
};

export async function connect(url?: string, localPath?: string): Promise<Database> {
  const schema = readFileSync(resolve(process.cwd(), "server/schema.sql"), "utf8");
  if (url) {
    const parsed = new URL(url);
    if (!["postgres:", "postgresql:"].includes(parsed.protocol) ||
        !(parsed.hostname === "db.wbxgrwezwfszfbcfpfgz.supabase.co" ||
          (parsed.hostname.endsWith(".pooler.supabase.com") && parsed.username === "postgres.wbxgrwezwfszfbcfpfgz"))) {
      throw new Error("Check the PayTag Batch Supabase connection URI.");
    }
    // Pin the endpoint and TLS policy even if the copied URI contains query options.
    parsed.search = "";
    const db = postgres(parsed.toString(), {ssl: {rejectUnauthorized: true}, prepare: false, max: 3, connect_timeout: 10,
      idle_timeout: 20, onnotice: () => {}});
    const adapt = (sql: Pick<typeof db, "unsafe">): Query =>
      async <T extends object>(text: string, args: string[] = []) => Array.from(await sql.unsafe<T[]>(text, args));
    try {
      await db.begin(async sql => {
        await sql.unsafe("select pg_advisory_xact_lock(684023)");
        await sql.unsafe(schema).simple();
      });
    } catch (e) { await db.end(); throw e; }
    return {query: adapt(db), atomic: async work => await db.begin(sql => work(adapt(sql))) as Awaited<ReturnType<typeof work>>,
      close: () => db.end()};
  }
  if (!localPath) throw new Error("Private statement database unavailable.");
  const {PGlite} = await import("@electric-sql/pglite");
  if (localPath !== "memory://") mkdirSync(dirname(localPath), {recursive:true,mode:0o700});
  const db = new PGlite(localPath);
  await db.exec(schema);
  const adapt = (sql: Pick<typeof db, "query">): Query =>
    async <T extends object>(text: string, args: string[] = []) => (await sql.query<T>(text, args)).rows;
  return {query: adapt(db), atomic: work => db.transaction(tx => work(adapt(tx))), close: () => db.close()};
}

const shared = globalThis as typeof globalThis & {paytagDb?: Promise<Database>};
export function database() {
  return shared.paytagDb ??= connect(process.env.DATABASE_URL,
    process.env.PAYTAG_LOCAL_DB === "1" ? resolve(".paytag/db") : undefined)
    .catch(error => { delete shared.paytagDb; throw error; });
}
