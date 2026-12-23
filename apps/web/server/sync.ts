import { database } from "./database.ts";
import { context, statement } from "./statement.ts";

// Run with the app stopped when using the single-process local database.
try {
  const db = await database();
  try {
    const data = await statement(db, context());
    if (data.suspended) throw new Error("Incomplete evidence");
    const paid = data.fees.filter(f => f.hash);
    console.log(data.local ? "Local PostgreSQL" : "Supabase", {
      invoices:data.fees.length, paid:paid.length, receipts:new Set(paid.map(f=>f.hash)).size,
      pending:Boolean(data.pending),
    });
  } finally { await db.close(); }
} catch {
  console.error("Sync failed. Check server database configuration, release WASM and Testnet RPC availability.");
  process.exitCode=1;
}
