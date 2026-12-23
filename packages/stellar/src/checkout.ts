import { rpc, scValToNative, Transaction } from "@stellar/stellar-sdk";
import { totalPayment } from "../../domain/src/money.ts";
import { transaction } from "./deployment.ts";
import { verifyBatchEvents } from "./evidence.ts";
import { gateVault } from "./gate-payment.ts";
import { assertPaymentOperation, batchOperation } from "./invocation.ts";
import { TESTNET } from "./network.ts";

export const liveLimit = 5;
export type Fee = {registration?:string|null; route: string; label: string; units: string; ref: string; due: string; w: string;
  refunded?: string; withdrawn?: string; hash?: string; transfer?: string; allocation?: string; ledger?: number; paid?: string; batch?: string};
export type StatementData = {suspended?: boolean; fees: Fee[]; pending?: string; local: boolean; message?: string};

export function batchGroup(row:Fee) {
  return row.registration || (row.ref.startsWith("REC-") ? row.ref.slice(0,5) : "original");
}

export function payment(payer: string, rows: Fee[], intentHex: string, until: bigint) {
  if (new Set(rows.map(batchGroup)).size!==1 || !rows.length || rows.length > liveLimit || new Set(rows.map(row => row.route)).size !== rows.length ||
      rows.some(row => row.hash || !Number.isFinite(Date.parse(row.due)) || Date.parse(row.due) <= Number(until) * 1000)) {
    throw new Error("Choose up to five distinct open, unexpired invoices.");
  }
  return {vault: gateVault, payer, intentHex, until, lines: rows.map(row =>
    ({route: row.route, units: BigInt(row.units), versionBefore: 1, grossBefore: 0n}))};
}

export function reviewTx(tx: Transaction, call: ReturnType<typeof payment>) {
  const env = tx.toEnvelope();
  if (env.type !== "envelopeTypeTx" || tx.networkPassphrase !== TESTNET.passphrase || tx.source !== call.payer ||
      tx.memo.type !== "none" || !tx.timeBounds || BigInt(tx.timeBounds.maxTime) > call.until ||
      BigInt(tx.fee) > 1000000n) throw new Error("Unexpected checkout transaction.");
  assertPaymentOperation(call, env.value.tx.operations);
}

export async function prepareCheckout(payer: string, rows: Fee[]) {
  const server = new rpc.Server(TESTNET.rpc, {timeout: 20000});
  const [account, ledger, network] = await Promise.all([server.getAccount(payer), server.getLatestLedger(), server.getNetwork()]);
  if (network.passphrase !== TESTNET.passphrase || Number(network.protocolVersion) !== 30) throw new Error("Check Testnet network.");
  const intent = Array.from(crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2,"0")).join("");
  const call = payment(payer, rows, intent, ledger.headerXdr.scpValue.closeTime + 240n);
  const raw = transaction(account, batchOperation(call, "simulate"));
  const sim = await server.simulateTransaction(raw);
  if (!rpc.Api.isSimulationSuccess(sim) || rpc.Api.isSimulationRestore(sim) || !sim.result ||
      scValToNative(sim.result.retval) !== totalPayment(call.lines.map(l => l.units))) {
    throw new Error("Simulation failed. Refresh invoices and check your USDC balance.");
  }
  const tx = rpc.assembleTransaction(raw, sim).build();
  reviewTx(tx, call);
  verifyBatchEvents(call, "SUCCESS", sim.events.filter(e => e.event.type.name === "contract")
    .map(({event}, i) => ({id: String(i), contractEventXdr: event.toXdr("base64")})));
  return {tx, server};
}
