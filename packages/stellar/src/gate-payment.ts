import { rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { transaction, type Plan } from "./deployment.ts";
import { invoices, nextStage } from "./registration.ts";
import { assertPaymentOperation, batchOperation } from "./invocation.ts";
import { verifyBatchEvents } from "./evidence.ts";

export const gateVault = "CAXGUYMOAYK6BV3KDXP2Y4J2DQ5JAXZMHBS5Z4JTTB2PPMWOCG6RGZEX";

export function twinCall(plan: Plan, payer: string, intentHex: string, until: bigint) {
  const vault = plan.vault.contractId();
  if (vault !== gateVault || payer === plan.merchant || payer === plan.treasury) {
    throw new Error("Unexpected Gate 1 accounts.");
  }
  const lines = invoices(plan).slice(0, 2).map(({id, units}) =>
    ({route: String(id), units, versionBefore: 1, grossBefore: 0n}));
  if (lines[0]!.route !== "14465872984186977060" || lines[1]!.route !== "18222267106187372418" ||
      lines.some(line => line.units !== 10000000n)) throw new Error("Gate 1 terms changed.");
  return {vault, payer, intentHex, until, lines};
}

export function checkEvents(call: ReturnType<typeof twinCall>, events: xdr.ContractEvent[]) {
  return verifyBatchEvents(call, "SUCCESS", events.map((event, index) => ({
    id: String(index), contractEventXdr: event.toXdr("base64"),
  })));
}

export async function prepareTwins(server: rpc.Server, plan: Plan, payer: string) {
  if (await nextStage(server, plan) !== "verified") throw new Error("Registration required.");
  const account = await server.getAccount(payer);
  const ledger = await server.getLatestLedger();
  const intent = Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, "0")).join("");
  const call = twinCall(plan, payer, intent, ledger.headerXdr.scpValue.closeTime + 240n);
  const tx = transaction(account, batchOperation(call, "simulate"));
  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || rpc.Api.isSimulationRestore(sim) ||
      !sim.result || scValToNative(sim.result.retval) !== 20000000n) {
    throw new Error("Batch unavailable. Check payment status and Customer balance.");
  }
  const prepared = rpc.assembleTransaction(tx, sim).build();
  const envelope = prepared.toEnvelope();
  if (envelope.type !== "envelopeTypeTx" || BigInt(prepared.fee) > 1000000n ||
      BigInt(prepared.timeBounds!.maxTime) > call.until) throw new Error("Unexpected fee or expiry.");
  assertPaymentOperation(call, envelope.value.tx.operations);
  checkEvents(call, sim.events.map(e => e.event).filter(e => e.type.name === "contract"));
  return {prepared, call};
}
