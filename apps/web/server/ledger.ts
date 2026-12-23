import assert from "node:assert/strict";
import { Transaction, rpc, scValToNative } from "@stellar/stellar-sdk";
import { TESTNET } from "../../../packages/stellar/src/network.ts";
import { decodeRoute } from "../../../packages/stellar/src/routes.ts";
import { gateVault } from "../../../packages/stellar/src/gate-payment.ts";
import { payment, reviewTx, type Fee } from "../../../packages/stellar/src/checkout.ts";
import { verifyBatchEvents } from "../../../packages/stellar/src/evidence.ts";
import { totalPayment } from "../../../packages/domain/src/money.ts";

export const original = "9cfa9ea34f6cc6b756dae0520088fd1df92e36911f4995b80cdeaf92bd05e24d";
const server = new rpc.Server(TESTNET.rpc, {timeout: 20000});

export function decode(tx: Transaction, payer: string, fees: Fee[]) {
  const op = tx.operations[0]!;
  assert.equal(op.type, "invokeHostFunction");
  assert.equal(op.func.type, "hostFunctionTypeInvokeContract");
  const [, intent, until, lines] = op.func.invokeContract.args;
  const selected = (scValToNative(lines!) as {w:string}[]).map(line => {
    const route = decodeRoute(gateVault, line.w);
    const row = fees.find(f => f.route === route);
    assert.ok(row);
    return row;
  });
  const call = payment(payer, selected, Buffer.from(scValToNative(intent!)).toString("hex"), scValToNative(until!));
  reviewTx(tx, call);
  return call;
}

export async function reconcile(hash: string, payer: string, fees: Fee[], expiry?: number) {
  const result = await server.getTransaction(hash);
  if (result.status === "FAILED") return "failed";
  if (result.status === "NOT_FOUND") {
    if ((hash === original && result.oldestLedger > 6395564) ||
        (expiry && result.oldestLedgerCloseTime >= expiry - 300)) return "archived";
    return expiry && result.latestLedgerCloseTime > expiry && result.oldestLedgerCloseTime < expiry - 300
      ? "expired" : "pending";
  }
  const tx = new Transaction(result.envelopeXdr.toXdr("base64"), TESTNET.passphrase);
  assert.equal(Buffer.from(tx.hash()).toString("hex"), hash);
  const call = decode(tx, payer, fees);
  const total = totalPayment(call.lines.map(l => l.units));
  assert.equal(scValToNative(result.returnValue!), total);
  const events = result.events.contractEventsXdr.flat().filter(e => e.type.name === "contract");
  const indexed = await server.getEvents({startLedger: result.ledger, endLedger: result.ledger + 1,
    filters: [{type: "contract", contractIds: [TESTNET.token, gateVault]}], limit: 1000});
  const matches = indexed.events.filter(e => e.txHash === hash);
  assert.equal(matches.length, events.length);
  const evidence = events.map((event, i) => {
    const entry = matches[i]!;
    assert.equal(entry.transactionIndex, result.applicationOrder);
    assert.equal(entry.ledger, result.ledger);
    assert.equal(entry.contractId!.contractId(), i % 2 === 0 && i < events.length - 1 ? TESTNET.token : gateVault);
    assert.deepEqual(entry.topic.map(t => t.toXdr("base64")), event.body.v0.topics.map(t => t.toXdr("base64")));
    assert.ok(entry.value.equals(event.body.v0.data));
    return {id: entry.id, contractEventXdr: event.toXdr("base64")};
  });
  const pairs = verifyBatchEvents(call, result.status, evidence);
  return {hash, ledger: result.ledger, paidAt: new Date(result.createdAt * 1000).toISOString(),
    intent: call.intentHex, batch: evidence.at(-1)!.id, pairs, total: total.toString()};
}
