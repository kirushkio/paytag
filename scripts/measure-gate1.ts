// Read-only. Never submit benchmark payments from the Customer account.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { TESTNET } from "../packages/stellar/src/network.ts";
import { deployment, transaction } from "../packages/stellar/src/deployment.ts";
import { invoices, nextStage } from "../packages/stellar/src/registration.ts";
import { batchOperation, assertPaymentOperation } from "../packages/stellar/src/invocation.ts";

const plan = deployment(process.env.TESTNET_MERCHANT!, process.env.TESTNET_TREASURY!,
  readFileSync("target/wasm32v1-none/release/paytag_vault.wasm"));
const server = new rpc.Server(TESTNET.rpc, {timeout: 20000});
if (await nextStage(server, plan) !== "verified") {
  throw new Error("Waiting for verified invoice registration. No payment simulated.");
}
const payer = process.env.TESTNET_CUSTOMER!;
const vault = plan.vault.contractId();
const rows = invoices(plan);
for (let round = 1; round <= 3; round++) {
  for (let size = 1; size <= rows.length; size++) {
    const account = await server.getAccount(payer);
    const ledger = await server.getLatestLedger();
    const lines = rows.slice(0, size).map(({id, units}) => ({route: String(id), units, versionBefore: 1}));
    const call = {vault, payer, lines, intentHex: randomBytes(32).toString("hex"),
      until: BigInt(ledger.headerXdr.scpValue.closeTime.toString()) + 180n};
    const tx = transaction(account, batchOperation(call, "simulate"));
    const start = performance.now();
    const sim = await server.simulateTransaction(tx);
    const latencyMs = Math.round(performance.now() - start);
    if (!rpc.Api.isSimulationSuccess(sim) || rpc.Api.isSimulationRestore(sim) || !sim.result ||
        scValToNative(sim.result.retval) !== lines.reduce((sum, line) => sum + line.units, 0n)) {
      throw new Error("Simulation failed at size " + size + (rpc.Api.isSimulationError(sim) ? sim.error : ""));
    }
    const prepared = rpc.assembleTransaction(tx, sim).build();
    const envelope = prepared.toEnvelope();
    if (envelope.type !== "envelopeTypeTx") throw new Error("Unexpected envelope");
    assertPaymentOperation(call, envelope.value.tx.operations);
    const {instructions, diskReadBytes, writeBytes, footprint} = sim.transactionData.build().resources;
    const events = sim.events.filter(e => e.event.type === xdr.ContractEventType.contract);
    console.log(JSON.stringify({round, size, ledger: sim.latestLedger, latencyMs,
      unsignedBytes: envelope.toXdr().length, instructions, diskReadBytes, writeBytes,
      readOnly: footprint.readOnly.length, readWrite: footprint.readWrite.length,
      contractEvents: events.length, eventBytes: events.reduce((sum, e) => sum + e.event.toXdr().length, 0),
      feeStroops: prepared.fee}));
  }
}
