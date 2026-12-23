import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { rpc, nativeToScVal, scValToNative, StrKey, xdr } from "@stellar/stellar-sdk";
import { checkAuthorization, deployment, inspectVault } from "../packages/stellar/src/deployment.ts";
import { TESTNET } from "../packages/stellar/src/network.ts";
import { invoiceStatus, invoices } from "../packages/stellar/src/registration.ts";

const file = "target/wasm32v1-none/release/paytag_vault.wasm";
const skip = !existsSync(file) && "Build the release WASM to run deployment checks";
const merchant = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 2));
const treasury = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 3));

test("deployment blocks unverified release bytes and invalid role assignments", () => {
  assert.throws(() => deployment(merchant, treasury, new Uint8Array()), /checksum/);
  assert.throws(() => deployment(merchant, merchant, new Uint8Array()), /addresses/);
  assert.throws(() => deployment(TESTNET.issuer, treasury, new Uint8Array()), /addresses/);
});

test("only the exact source-authorized vault creation and constructor are allowed", {skip}, () => {
  const wasm = readFileSync(file);
  const plan = deployment(merchant, treasury, wasm);
  const {config, operations, vault} = plan;
  assert.equal(deployment(merchant, treasury, wasm).vault.contractId(), vault.contractId());
  assert.notEqual(deployment(treasury, merchant, wasm).vault.contractId(), vault.contractId());
  assert.deepEqual(scValToNative(config), {
    cap: 5, issuer: TESTNET.issuer, owner: merchant, register_cap: 5, token: TESTNET.token, treasury,
  });
  const body = operations.deploy.body;
  assert.equal(body.type, "invokeHostFunction");
  const fn = body.invokeHostFunctionOp.hostFunction;
  assert.equal(fn.type, "hostFunctionTypeCreateContractV2");
  assert.ok(config.equals(fn.createContractV2.constructorArgs[0]!));
  const auth = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractV2HostFn(fn.createContractV2),
      subInvocations: [new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          new xdr.InvokeContractArgs({contractAddress: vault.address().toScAddress(),
            functionName: "__constructor", args: [config]})),
        subInvocations: [],
      })],
    }),
  });
  checkAuthorization(plan, "deploy", [auth]);
  checkAuthorization(plan, "upload", []);
  assert.throws(() => checkAuthorization(plan, "upload", [auth]));
  assert.throws(() => checkAuthorization(plan, "deploy", []));
  auth.rootInvocation.subInvocations.pop();
  assert.throws(() => checkAuthorization(plan, "deploy", [auth]));
});

test("resume deployment from ledger code and verify the exact on-chain config", {skip}, async () => {
  const wasm = readFileSync(file);
  const plan = deployment(merchant, treasury, wasm);
  const entries: rpc.Api.LedgerEntryResult[] = [];
  let config = plan.config;
  const server = {
    getNetwork: async () => ({passphrase: TESTNET.passphrase, protocolVersion: 30}),
    getLedgerEntries: async () => ({entries}),
    simulateTransaction: async (tx: {operations: {func: xdr.HostFunction}[]}) => {
      const fn = tx.operations[0]!.func;
      assert.equal(fn.type, "hostFunctionTypeInvokeContract");
      const method = fn.invokeContract.functionName.toString();
      assert.ok(["decimals", "get_config"].includes(method));
      return {transactionData: {}, result: {retval: method === "decimals" ? xdr.ScVal.scvU32(7) : config}};
    },
  } as unknown as rpc.Server;
  assert.equal(await inspectVault(server, plan), "upload");
  const hash = plan.wasmHash;
  entries.push({
    key: xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({hash})),
    val: xdr.LedgerEntryData.contractCode(new xdr.ContractCodeEntry({hash, code: wasm, ext: xdr.ContractCodeEntryExt.v0()})),
  });
  assert.equal(await inspectVault(server, plan), "deploy");
  entries.push({
    key: plan.vault.getFootprint(),
    val: xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({
      ext: xdr.ExtensionPoint.v0(), contract: plan.vault.address().toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(), durability: xdr.ContractDataDurability.persistent,
      val: xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({
        executable: xdr.ContractExecutable.contractExecutableWasm(hash), storage: null,
      })),
    })),
  });
  assert.equal(await inspectVault(server, plan), "verified");
  config = deployment(treasury, merchant, wasm).config;
  await assert.rejects(inspectVault(server, plan), /mismatch/);
});

test("Gate 1 uses five stable routes and two distinct full-dollar invoices", {skip}, () => {
  const plan = deployment(merchant, treasury, readFileSync(file));
  const rows = invoices(plan);
  assert.equal(new Set(rows.map(row => row.id)).size, 5);
  assert.deepEqual(rows.map(row => row.id), invoices(plan).map(row => row.id));
  assert.deepEqual(rows.slice(0, 2).map(row => row.name), ["Library", "Laboratory"]);
  assert.deepEqual(rows.map(row => row.units), [10000000n, 10000000n, 50000000n, 20000000n, 5000000n]);
  for (const row of rows) {
    const draft = scValToNative(row.terms);
    assert.equal(draft.id, row.id);
    assert.equal(draft.face, row.units);
    assert.equal(draft.partial, false);
    assert.deepEqual(draft.group, scValToNative(rows[0]!.terms).group);
  }
});

test("Recording 02 board checks the exact terms and distinguishes registration from payment", {skip}, () => {
  const plan = deployment(merchant,treasury,readFileSync(file));
  const [item, other] = invoices(plan,2);
  assert.ok(item && other);
  const sc = xdr.ScVal;
  const now = Date.parse(item.deadline)-10000;
  const state = (gross:bigint, refunded=0n, cancelled=false) => sc.scvMap(Object.entries({
    cancelled:sc.scvBool(cancelled), gross:nativeToScVal(gross,{type:"i128"}),
    refunded:nativeToScVal(refunded,{type:"i128"}), terms:item.terms, version:sc.scvU32(gross ? 2 : 1)
  }).map(([k,val])=>new xdr.ScMapEntry({key:sc.scvSymbol(k),val})));
  assert.equal(invoiceStatus(item,sc.scvVoid(),now),"Draft");
  assert.equal(invoiceStatus(item,state(0n),now),"Open");
  assert.equal(invoiceStatus(item,state(0n),now+10000),"Expired");
  assert.equal(invoiceStatus(item,state(0n,0n,true),now),"Cancelled");
  assert.equal(invoiceStatus(item,state(item.units),now),"Paid");
  assert.equal(invoiceStatus(item,state(item.units,10n),now),"Refund issued");
  assert.throws(()=>invoiceStatus(item,state(10n),now),/Unexpected/);
  assert.throws(()=>invoiceStatus(other,state(0n),now),/mismatch/);
});
