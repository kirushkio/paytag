import {StartupFailure, safeFailure} from "./diagnostics.ts";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { Pool, type PoolClient } from "pg";
import { rootCertificates } from "node:tls";

export type Query = <T extends object = Record<string, unknown>>(text: string, args?: string[]) => Promise<T[]>;
export type Database = {
  query: Query;
  atomic: <T>(work: (query: Query) => Promise<T>) => Promise<T>;
  close: () => Promise<void>;
};

export function hostedOptions(url:string) {
  let parsed: URL;
  try {
    parsed = new URL(url);
    const password = decodeURIComponent(parsed.password);
    if (!password || /^\[.*\]$/.test(password) || /[\s#]/.test(url) ||
        !["postgres:", "postgresql:"].includes(parsed.protocol)) throw new Error();
  } catch { throw new StartupFailure("URI"); }
  const project = "wbxgrwezwfszfbcfpfgz";
  const direct = parsed.hostname === "db."+project+".supabase.co" && parsed.username === "postgres";
  const pooler = parsed.hostname.endsWith(".pooler.supabase.com") && parsed.username === "postgres."+project;
  if (!(pooler || direct) || parsed.pathname !== "/postgres") throw new StartupFailure("PROJECT");
  if ((parsed.port && parsed.port !== "5432") || parsed.searchParams.get("sslmode")==="disable") {
    throw new StartupFailure("MODE");
  }
  // Discard all URL options including sslmode and sslrootcert. pg never receives a URI.
  parsed.search = "";
  const ca = readFileSync(resolve(process.cwd(), "server/prod-ca-2021.crt"), "utf8");
  return {
    host: parsed.hostname, port: 5432, user: parsed.username,
    password: decodeURIComponent(parsed.password), database: "postgres",
    // Pooler endpoints may also present a publicly issued certificate.
    ssl: { ca: [ca, ...rootCertificates], rejectUnauthorized: true, servername: parsed.hostname },
    max: 3, connectionTimeoutMillis: 10000, idleTimeoutMillis: 20000,
  };
}

export async function connect(url?: string, localPath?: string): Promise<Database> {
  let schema: string;
  try { schema = readFileSync(resolve(process.cwd(), "server/schema.sql"), "utf8"); }
  catch { throw new StartupFailure("SCHEMA"); }
  if (url) {
    const db = new Pool(hostedOptions(url));
    db.on("error", error => console.error(safeFailure("CONNECT", error).message));
    const adapt = (sql: Pool | PoolClient): Query =>
      async <T extends object>(text: string, args: string[] = []) =>
        (await sql.query(text, args)).rows as T[];
    const atomic = async <T>(work: (query: Query) => Promise<T>): Promise<T> => {
      const client = await db.connect();
      let discard = false;
      try {
        await client.query("BEGIN");
        const result = await work(adapt(client));
        await client.query("COMMIT");
        return result;
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch { discard = true; }
        throw error;
      } finally { client.release(discard); }
    };
    let connected = false;
    try {
      await db.query("select 1");
      connected = true;
      await atomic(async query => {
        await query("select pg_advisory_xact_lock(684023)");
        await query(schema);
      });
    } catch (e) { await db.end(); throw safeFailure(connected ? "SCHEMA":"CONNECT",e); }
    return {query: adapt(db), atomic, close: () => db.end()};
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
