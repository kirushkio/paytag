import { database } from "./database.ts";
import { context, statement } from "./statement.ts";
import { safeFailure, StartupFailure, type Stage } from "./diagnostics.ts";

let stage: Stage = "CONFIG";
try {
  const hosted = process.argv.includes("--hosted");
  if (hosted && (!process.env.DATABASE_URL || process.env.PAYTAG_LOCAL_DB)) throw new StartupFailure("CONFIG");
  stage = "VAULT";
  const ctx = context();
  console.log("[PAYTAG_VAULT_OK] Release WASM and public roles verified.");
  stage = "CONNECT";
  const db = await database();
  try {
    console.log(process.env.DATABASE_URL ? "[PAYTAG_DB_OK] PostgreSQL TLS and schema ready." : "[PAYTAG_DB_OK] Local PostgreSQL ready.");
    stage = "SYNC";
    const data = await statement(db, ctx,undefined,true);
    if (data.suspended) throw new StartupFailure("SYNC");
    const paid = data.fees.filter(f => f.hash);
    console.log(data.local ? "Local PostgreSQL" : "Supabase", {
      invoices:data.fees.length, paid:paid.length, receipts:new Set(paid.map(f=>f.hash)).size,
      pending:Boolean(data.pending),
    });
    stage = "CLOSE";
  } finally { await db.close(); }
} catch (error) {
  if (stage==="VAULT" && (error as NodeJS.ErrnoException)?.code==="ENOENT") stage="WASM";
  console.error(safeFailure(stage,error).message);
  process.exitCode=1;
}
