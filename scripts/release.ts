import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { rpc, xdr } from "@stellar/stellar-sdk";
import { deployment, inspectVault, RELEASE_SHA256 } from "../packages/stellar/src/deployment.ts";
import { TESTNET } from "../packages/stellar/src/network.ts";
import { gateVault } from "../packages/stellar/src/gate-payment.ts";
import {createHash} from "node:crypto";
const archive = JSON.parse(readFileSync("apps/web/server/gate1-archive.json","utf8"));

const path = "target/wasm32v1-none/release/paytag_vault.wasm";
const server = new rpc.Server(TESTNET.rpc,{timeout:20000});
async function download() {
  const key=xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({hash:RELEASE_SHA256}));
  const code=(await server.getLedgerEntries(key)).entries[0]?.val;
  assert.ok(code?.type==="contractCode","Release unavailable on Testnet");
  return code.value.code;
}
const bytes=existsSync(path)?readFileSync(path):await download();
const plan=deployment(process.env.TESTNET_MERCHANT!,process.env.TESTNET_TREASURY!,bytes);
assert.equal(plan.vault.contractId(),gateVault);
assert.equal(createHash("sha256").update(gateVault+"/"+process.env.TESTNET_CUSTOMER).digest("hex"),archive.scopeHash);
assert.equal(await inspectVault(server,plan),"verified");
if (!existsSync(path)) {
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,bytes,{flag:"wx"});
}
console.log("Testnet release, wallet scope and vault settings verified",RELEASE_SHA256);
