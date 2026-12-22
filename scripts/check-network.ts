import { Account, Contract, TransactionBuilder, rpc, scValToNative } from "@stellar/stellar-sdk";
import { TESTNET, checkNetwork } from "../packages/stellar/src/network.ts";

const server = new rpc.Server(TESTNET.rpc, { timeout: 20000 });
const network = await server.getNetwork();
// The public issuer is only a source placeholder for this read-only simulation.
const tx = new TransactionBuilder(new Account(TESTNET.issuer, "0"), {
  fee: "100", networkPassphrase: TESTNET.passphrase,
}).addOperation(new Contract(TESTNET.token).call("decimals")).setTimeout(60).build();
const simulation = await server.simulateTransaction(tx);
if (!rpc.Api.isSimulationSuccess(simulation) || !simulation.result) {
  throw new Error("Cannot read Testnet USDC decimals");
}
const decimals = scValToNative(simulation.result.retval);
checkNetwork(network.passphrase, Number(network.protocolVersion), decimals);
console.log({ network, decimals, token: TESTNET.token, ledger: simulation.latestLedger });
