import {
  Account, Address, BASE_FEE, Contract, Operation, StrKey, TransactionBuilder, hash, rpc, xdr,
} from "@stellar/stellar-sdk";
import { TESTNET, checkNetwork } from "./network.ts";

export const RELEASE_SHA256 = "0b08d91dfa5c49de78860ce98e0fff3584269fdb0d0418bfb8a9892aafd18838";
export const networkPassphrase = TESTNET.passphrase;
export type Step = "upload" | "deploy";
const encode = (text: string) => new TextEncoder().encode(text);
const address = (value: string) => Address.fromString(value).toScVal();

export function deployment(merchant: string, treasury: string, wasm: Uint8Array) {
  if (merchant === treasury || [merchant, treasury].some(key =>
    !StrKey.isValidEd25519PublicKey(key) || key === TESTNET.issuer)) {
    throw new Error("Check Merchant and Treasury public addresses.");
  }
  const wasmHash = hash(wasm);
  if (!new xdr.Hash(wasmHash).equals(new xdr.Hash(RELEASE_SHA256))) {
    throw new Error("Release WASM checksum mismatch. Deployment blocked.");
  }
  // Sorted Soroban struct keys. Five is the immutable profiling ceiling, not a live checkout limit.
  const config = xdr.ScVal.scvMap(Object.entries({
    cap: xdr.ScVal.scvU32(5), issuer: address(TESTNET.issuer), owner: address(merchant),
    register_cap: xdr.ScVal.scvU32(5), token: address(TESTNET.token), treasury: address(treasury),
  }).map(([name, val]) => new xdr.ScMapEntry({key: xdr.ScVal.scvSymbol(name), val})));
  // Re-opening the preview must resolve to the same vault even if the receipt was lost.
  const salt = hash(encode("PayTag/Gate1/" + RELEASE_SHA256 + "/" + config.toXdr("base64")));
  const deployer = Address.fromString(merchant);
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(new xdr.HashIdPreimageContractId({
    networkId: hash(encode(networkPassphrase)),
    contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
      new xdr.ContractIdPreimageFromAddress({address: deployer.toScAddress(), salt})),
  }));
  const vault = new Contract(StrKey.encodeContract(hash(preimage.toXdr())));
  const operations = {
    upload: Operation.uploadContractWasm({wasm}),
    deploy: Operation.createCustomContract({address: deployer, wasmHash, salt, constructorArgs: [config]}),
  };
  return {merchant, treasury, wasmHash, config, vault, operations};
}

export type Plan = ReturnType<typeof deployment>;

export function transaction(account: Account, operation: xdr.Operation) {
  return new TransactionBuilder(account, {fee: BASE_FEE, networkPassphrase})
    .addOperation(operation).setTimeout(180).build();
}

export async function read(server: rpc.Server, plan: Plan, operation: xdr.Operation) {
  const simulation = await server.simulateTransaction(transaction(new Account(plan.merchant, "0"), operation));
  if (!rpc.Api.isSimulationSuccess(simulation) || !simulation.result || rpc.Api.isSimulationRestore(simulation)) {
    throw new Error("Testnet could not verify the contract. Refresh to retry.");
  }
  return simulation.result.retval;
}

export async function inspectVault(server: rpc.Server, plan: Plan): Promise<Step | "verified"> {
  const codeKey = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({hash: plan.wasmHash}));
  const instanceKey = plan.vault.getFootprint();
  const [network, decimals, ledger] = await Promise.all([
    server.getNetwork(),
    read(server, plan, new Contract(TESTNET.token).call("decimals")),
    server.getLedgerEntries(codeKey, instanceKey),
  ]);
  checkNetwork(network.passphrase, Number(network.protocolVersion),
    decimals.type === "scvU32" ? decimals.value : -1);
  const code = ledger.entries.find(entry => entry.key.equals(codeKey))?.val;
  const instance = ledger.entries.find(entry => entry.key.equals(instanceKey))?.val;
  if (!code && !instance) return "upload";
  if (code?.type !== "contractCode" || !code.value.hash.equals(new xdr.Hash(plan.wasmHash)) ||
      !new xdr.Hash(hash(code.value.code)).equals(code.value.hash)) {
    throw new Error("Testnet release code verification failed.");
  }
  if (!instance) return "deploy";
  if (instance.type !== "contractData" || instance.value.val.type !== "scvContractInstance" ||
      !instance.value.val.value.executable.equals(xdr.ContractExecutable.contractExecutableWasm(plan.wasmHash)) ||
      !(await read(server, plan, plan.vault.call("get_config"))).equals(plan.config)) {
    throw new Error("Vault executable or configuration mismatch. Stop here.");
  }
  return "verified";
}

// Accept only source-account authorization for the exact create call and its owner check.
export function checkAuthorization(plan: Plan, step: Step, auth: readonly xdr.SorobanAuthorizationEntry[]) {
  const body = plan.operations.deploy.body;
  if (body.type !== "invokeHostFunction") throw new Error("Invalid deployment operation.");
  const host = body.invokeHostFunctionOp.hostFunction;
  if (host.type !== "hostFunctionTypeCreateContractV2") throw new Error("Invalid deployment function.");
  const constructor = new xdr.InvokeContractArgs({
    contractAddress: plan.vault.address().toScAddress(), functionName: "__constructor", args: [plan.config],
  });
  const expected = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractV2HostFn(host.createContractV2),
      subInvocations: [new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(constructor),
        subInvocations: [],
      })],
    }),
  });
  if (step === "upload" ? auth.length !== 0 : auth.length !== 1 || !expected.equals(auth[0]!)) {
    throw new Error("Unexpected authorization in deployment simulation.");
  }
}

export async function prepareStep(server: rpc.Server, plan: Plan, step: Step) {
  if (await inspectVault(server, plan) !== step) throw new Error("Deployment state changed. Refresh.");
  const tx = transaction(await server.getAccount(plan.merchant), plan.operations[step]);
  const simulation = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(simulation) || !simulation.result || rpc.Api.isSimulationRestore(simulation)) {
    throw new Error("Testnet simulation failed. No signature requested.");
  }
  const expected = step === "upload" ? xdr.ScVal.scvBytes(plan.wasmHash) : plan.vault.address().toScVal();
  if (!simulation.result.retval.equals(expected)) throw new Error("Unexpected deployment result.");
  checkAuthorization(plan, step, simulation.result.auth);
  const prepared = rpc.assembleTransaction(tx, simulation).build();
  if (BigInt(prepared.fee) > 30_000_000n) throw new Error("Fee exceeds 3 test XLM. Signing blocked.");
  return prepared;
}
