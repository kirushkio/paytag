import {StartupFailure, safeFailure} from "./diagnostics.ts";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import postgres from "postgres";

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
  // Pass explicit fields. Never let URI options override verified TLS or connection settings.
  return {host:parsed.hostname,port:5432,username:parsed.username,password:decodeURIComponent(parsed.password),
    database:"postgres",ssl:{rejectUnauthorized:true,servername:parsed.hostname},prepare:false,
    max:3,connect_timeout:10,idle_timeout:20,onnotice:()=>{}};
}

export async function connect(url?: string, localPath?: string): Promise<Database> {
  let schema: string;
  try { schema = readFileSync(resolve(process.cwd(), "server/schema.sql"), "utf8"); }
  catch { throw new StartupFailure("SCHEMA"); }
  if (url) {
    const db = postgres(hostedOptions(url));
    const adapt = (sql: Pick<typeof db, "unsafe">): Query =>
      async <T extends object>(text: string, args: string[] = []) => Array.from(await sql.unsafe<T[]>(text, args));
    let connected = false;
    try {
      await db.unsafe("select 1");
      connected = true;
      await db.begin(async sql => {
        await sql.unsafe("select pg_advisory_xact_lock(684023)");
        await sql.unsafe(schema).simple();
      });
    } catch (e) { await db.end(); throw safeFailure(connected ? "SCHEMA":"CONNECT",e); }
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
