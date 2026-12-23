import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rpc, scValToNative, Transaction, xdr } from "@stellar/stellar-sdk";
import { TESTNET } from "../packages/stellar/src/network.ts";
import { deployment, inspectVault, read } from "../packages/stellar/src/deployment.ts";
import { twinCall } from "../packages/stellar/src/gate-payment.ts";
import { assertPaymentOperation } from "../packages/stellar/src/invocation.ts";
import { verifyBatchEvents } from "../packages/stellar/src/evidence.ts";

const hash = "9cfa9ea34f6cc6b756dae0520088fd1df92e36911f4995b80cdeaf92bd05e24d";
const payer = process.env.TESTNET_CUSTOMER!;
const plan = deployment(process.env.TESTNET_MERCHANT!, process.env.TESTNET_TREASURY!,
  readFileSync("target/wasm32v1-none/release/paytag_vault.wasm"));
const server = new rpc.Server(TESTNET.rpc, {timeout: 20000});
assert.equal(await inspectVault(server, plan), "verified");
const result = await server.getTransaction(hash);
assert.equal(result.status, rpc.Api.GetTransactionStatus.SUCCESS);
assert.equal(result.ledger, 6395564);
assert.equal(scValToNative(result.returnValue!), 20000000n);
const tx = new Transaction(result.envelopeXdr.toXdr("base64"), TESTNET.passphrase);
assert.equal(Buffer.from(tx.hash()).toString("hex"), hash);
assert.equal(tx.source, payer);
assert.equal(tx.signatures.length, 1);
const op = tx.operations[0]!;
assert.equal(op.type, "invokeHostFunction");
assert.equal(op.func.type, "hostFunctionTypeInvokeContract");
const [, intent, until] = op.func.invokeContract.args;
const intentHex = Buffer.from(scValToNative(intent!)).toString("hex");
const call = twinCall(plan, payer, intentHex, scValToNative(until!));
assert.equal(result.envelopeXdr.type, "envelopeTypeTx");
assertPaymentOperation(call, result.envelopeXdr.value.tx.operations);
const page = await server.getEvents({startLedger: result.ledger, endLedger: result.ledger + 1,
  filters: [{type: "contract", contractIds: [TESTNET.token, call.vault]}], limit: 1000});
const indexed = page.events.filter(e => e.txHash === hash);
const events = result.events.contractEventsXdr.flat().filter(e => e.type.name === "contract");
assert.equal(indexed.length, events.length);
const evidence = events.map((event, i) => {
  const entry = indexed[i]!;
  assert.equal(entry.transactionIndex, result.applicationOrder);
  assert.equal(entry.contractId!.contractId(), i === 0 || i === 2 ? TESTNET.token : call.vault);
  assert.ok(event.body.v0.equals(new xdr.ContractEventV0({topics: entry.topic, data: entry.value})));
  return {id: entry.id, contractEventXdr: event.toXdr("base64")};
});
const pairs = verifyBatchEvents(call, result.status, evidence);
const get = async (name: string, ...args: xdr.ScVal[]) =>
  scValToNative(await read(server, plan, plan.vault.call(name, ...args)));
const batch = await get("get_batch", intent!);
assert.equal(batch.payer, payer);
assert.equal(batch.sum, 20000000n);
assert.deepEqual(batch.ids, call.lines.map(l => BigInt(l.route)));
for (const line of call.lines) {
  const id = xdr.ScVal.scvU64(BigInt(line.route));
  const key = xdr.ScVal.scvMap([new xdr.ScMapEntry({key: xdr.ScVal.scvSymbol("id"), val: id}),
    new xdr.ScMapEntry({key: xdr.ScVal.scvSymbol("intent"), val: intent!})]);
  const allocation = await get("get_payment_allocation", key);
  assert.equal(allocation.payer, payer);
  assert.equal(allocation.gross, line.units);
  const available = await get("get_available_balance", key);
  assert.equal(available, allocation.gross - allocation.refunded - allocation.withdrawn);
  console.log(line.route, allocation, {available});
}
console.log({hash, intentHex, pairs, batchEvent: indexed[4]!.id, batch,
  held: await get("get_managed_held"), balance: await get("get_vault_balance")});
