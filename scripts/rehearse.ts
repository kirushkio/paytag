// Read-only rehearsal. No signing, reservation or submission.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {rpc, scValToNative, xdr} from "@stellar/stellar-sdk";
import {TESTNET} from "../packages/stellar/src/network.ts";
import {deployment, read} from "../packages/stellar/src/deployment.ts";
import {invoices, inspectInvoices, prepareRegistration} from "../packages/stellar/src/registration.ts";
import {prepareCheckout} from "../packages/stellar/src/checkout.ts";
import {encodeRoute} from "../packages/stellar/src/routes.ts";

const payer = process.env.TESTNET_CUSTOMER!;
const plan = deployment(process.env.TESTNET_MERCHANT!, process.env.TESTNET_TREASURY!,
  readFileSync("target/wasm32v1-none/release/paytag_vault.wasm"));
const server = new rpc.Server(TESTNET.rpc, {timeout:20000});
const recording = process.argv.includes("--03") ? 3 : 2;
const rows = invoices(plan,recording);
for (const row of rows) console.log(row.name,String(row.id),String(row.units));
const res = await fetch("https://horizon-testnet.stellar.org/accounts/"+payer);
assert.ok(res.ok);
const account = await res.json();
const usdc = account.balances.find((b:{asset_code:string,asset_issuer:string})=>b.asset_code==="USDC" && b.asset_issuer===TESTNET.issuer);
assert.ok(usdc?.is_authorized);
const funded = BigInt(usdc.balance.replace(".",""))-BigInt(usdc.selling_liabilities.replace(".",""))>=40000000n;
assert.equal(rows.reduce((sum,r)=>sum+r.units,0n),40000000n);
for (const b of account.balances) {
  if (b.asset_type==="native" || (b.asset_code==="USDC" && b.asset_issuer===TESTNET.issuer))
    console.log(b.asset_code ?? "XLM",b.balance,b.selling_liabilities,b.is_authorized);
}
const {stage,rows:checked} = await inspectInvoices(server,plan,recording);
console.log("Recording 0"+recording,checked.map(row=>row.status));
if (stage === "verified" && !checked.every(row=>row.status === "Open")) {
  console.log("Skipping checkout. Only a complete set of five open invoices can be rehearsed.");
  process.exit(0);
}
if (!funded) console.log("Customer needs more Testnet USDC before a 4.00 payment.");
if (stage === "register") {
  const registration = await prepareRegistration(server,plan,recording);
  assert.equal(registration.signatures.length,0);
  console.log("Unsigned register_many simulation verified, fee stroops",registration.fee);
  process.exit(0);
}
assert.equal(stage,"verified");
assert.ok(funded,"Insufficient Customer USDC for checkout.");
for (const row of rows) {
  const state = scValToNative(await read(server,plan,plan.vault.call("get_invoice",xdr.ScVal.scvU64(row.id))));
  assert.deepEqual([state.gross,state.refunded,state.version,state.cancelled],[0n,0n,1,false]);
  console.log(row.name,String(row.id),state.gross,state.version);
}
const {tx} = await prepareCheckout(payer, rows.map(({id,name,units,deadline}) => ({
  route:String(id), label:name, ref:name, units:String(units), due:deadline,
  w:encodeRoute(plan.vault.contractId(),String(id))
})));
assert.equal(tx.signatures.length,0);
console.log("Verified five transfer/allocation pairs and batch total",tx.operations.length,"operation, fee stroops",tx.fee);
