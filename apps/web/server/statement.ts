import archive from "./gate1-archive.json" with {type:"json"};
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { deployment } from "../../../packages/stellar/src/deployment.ts";
import { gateVault } from "../../../packages/stellar/src/gate-payment.ts";
import { invoices, due } from "../../../packages/stellar/src/registration.ts";
import { encodeRoute } from "../../../packages/stellar/src/routes.ts";
import type { Fee, StatementData } from "../../../packages/stellar/src/checkout.ts";
import type { Database } from "./database.ts";
import { reconcile } from "./ledger.ts";

export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const nonce = () => randomBytes(32).toString("hex");

export function context() {
  const payer = process.env.TESTNET_CUSTOMER!;
  const plan = deployment(process.env.TESTNET_MERCHANT!, process.env.TESTNET_TREASURY!,
    readFileSync(resolve("../../target/wasm32v1-none/release/paytag_vault.wasm")));
  if (plan.vault.contractId() !== gateVault || !payer) throw new Error("Wrong deployment");
  return {payer, scope: gateVault + "/" + payer, plan};
}

export async function seed(db: Database, {scope, plan}: ReturnType<typeof context>) {
  const refs = ["INV-103","INV-104","INV-101","INV-102","INV-105"];
  await db.atomic(async query => {
    for (const [i, item] of invoices(plan).entries()) {
      await query(`insert into paytag.invoice(scope,route,ref,label,units,due)
        values ($1,$2,$3,$4,$5,$6) on conflict(scope,route) do nothing`,
        [scope,String(item.id),refs[i]!,item.name,String(item.units),due]);
    }
  });
}

export async function list(db: Database, scope: string): Promise<Fee[]> {
  const rows = await db.query<Fee>(`select i.route,i.ref,i.label,i.units::text,i.due,i.registration,a.hash,
      a.transfer_event as transfer,a.allocation_event as allocation,r.ledger,r.paid_at as paid,r.batch_event as batch,
      coalesce((select sum(units) from paytag.outflow o where o.scope=i.scope and o.route=i.route and o.kind='refunded'),0)::text refunded,
      coalesce((select sum(units) from paytag.outflow o where o.scope=i.scope and o.route=i.route and o.kind='withdrawn'),0)::text withdrawn
    from paytag.invoice i left join paytag.allocation a using(scope,route)
    left join paytag.receipt r on r.scope=a.scope and r.hash=a.hash
    where i.scope=$1 order by i.ref`, [scope]);
  return rows.map(row => ({...row, w: encodeRoute(gateVault, row.route)}));
}

type Proof = Exclude<Awaited<ReturnType<typeof reconcile>>, string>;
export async function post(db: Database, scope: string, proof: Proof) {
  // Reject truncated or duplicated evidence before it can close a pending attempt.
  const events = [proof.batch, ...proof.pairs.flatMap(p => [p.transferEvent, p.allocationEvent])];
  if (!proof.pairs.length || events.some(id => !id) || new Set(events).size !== events.length ||
      new Set(proof.pairs.map(p => p.route)).size !== proof.pairs.length ||
      proof.pairs.reduce((sum,p) => sum + BigInt(p.units), 0n) !== BigInt(proof.total)) {
    throw new Error("Incomplete batch evidence");
  }
  await db.atomic(async query => {
    const inserted = await query(`insert into paytag.receipt(scope,hash,intent,ledger,paid_at,batch_event,total)
      values($1,$2,$3,$4,$5,$6,$7) on conflict(scope,hash) do nothing returning hash`,
      [scope,proof.hash,proof.intent,String(proof.ledger),proof.paidAt,proof.batch,proof.total]);
    if (inserted.length) {
      for (const pair of proof.pairs) {
        const credit = await query(`insert into paytag.allocation(scope,route,hash,transfer_event,allocation_event,units)
          select scope,route,$3,$4,$5,units from paytag.invoice where scope=$1 and route=$2 and units=$6 returning route`,
          [scope,pair.route,proof.hash,pair.transferEvent,pair.allocationEvent,pair.units]);
        if (!credit.length) throw new Error("Invoice mismatch");
      }
    }
    // A duplicate hash is safe only when every stored field agrees.
    const stored = await query<{route:string; units:string; transfer:string; allocation:string}>(`
      select a.route,a.units::text,a.transfer_event as transfer,a.allocation_event as allocation
      from paytag.receipt r join paytag.allocation a using(scope,hash)
      where r.scope=$1 and r.hash=$2 and r.intent=$3 and r.ledger=$4 and r.paid_at=$5
        and r.batch_event=$6 and r.total=$7`,
      [scope,proof.hash,proof.intent,String(proof.ledger),proof.paidAt,proof.batch,proof.total]);
    if (stored.length !== proof.pairs.length || !proof.pairs.every(p => stored.some(row =>
      row.route === p.route && row.units === p.units && row.transfer === p.transferEvent &&
      row.allocation === p.allocationEvent))) throw new Error("Conflicting receipt evidence");
    await query("delete from paytag.attempt where scope=$1 and hash=$2", [scope,proof.hash]);
  });
}

export async function statement(db: Database, ctx: ReturnType<typeof context>, recover?: string, strict=false): Promise<StatementData> {
  const {scope,payer} = ctx;
  if (digest(scope) !== archive.scopeHash) throw new Error("Wrong statement owner");
  let fees = await list(db, scope);
  if (!fees.length) {
    await seed(db, ctx);
    fees = await list(db, scope);
  }
  const {ingest} = await import("./ingest.ts");
  const healthy = await ingest(db,ctx,strict);
  fees = await list(db,scope);
  const [attempt] = await db.query<{hash:string; expiry:string}>(
    "select hash,until_epoch::text as expiry from paytag.attempt where scope=$1", [scope]);
  let pending: string | undefined = attempt?.hash;
  let message: string | undefined;
  if (!healthy) return {fees,pending,suspended:true,local:!process.env.DATABASE_URL,
    message:"Verification incomplete. Checkout paused until a successful refresh."};
  const targets = new Set([pending, recover]);
  for (const hash of targets) {
    if (!hash || fees.some(f => f.hash === hash)) continue;
    const result = await reconcile(hash, payer, fees, hash === pending ? Number(attempt?.expiry) : undefined);
    if (typeof result === "string") {
      if (result === "archived") {
        message = "Transaction outside RPC history. Keep the original hash for manual review.";
      } else if (result === "pending") {
        message = "Waiting for Stellar confirmation. Refresh to check again.";
      } else {
        await db.query("delete from paytag.attempt where scope=$1 and hash=$2", [scope,hash]);
        if (hash === pending) pending = undefined;
        message = "The transaction failed or expired. No receipt issued.";
      }
    } else {
      // Only the ordered ingestion path may publish receipts.
      message = "Transaction found. Refresh to confirm the next ledger.";
    }
  }
  return {fees,pending,local: !process.env.DATABASE_URL,message};
}
