import assert from "node:assert/strict";
import {Keypair,Transaction,xdr} from "@stellar/stellar-sdk";
import {customInvoices,type DraftInput} from "../../../packages/stellar/src/custom.ts";
import {TESTNET} from "../../../packages/stellar/src/network.ts";
import type {context} from "./statement.ts";
import type {Query} from "./database.ts";

type Context=ReturnType<typeof context>;

// Verify the merchant's exact signed call before storing private metadata.
// A registration signature never grants a read session. Never store the envelope.
export async function saveRegistration(q:Query,ctx:Context,input:DraftInput[],signed:string) {
  const {plan,scope}=ctx;
  const now=Date.now();
  const items=customInvoices(plan.vault.contractId(),input,now);
  const tx=new Transaction(signed,TESTNET.passphrase);
  const expiry=Number(tx.timeBounds?.maxTime);
  assert.ok(expiry>now/1000 && expiry<=now/1000+300);
  assert.equal(tx.source,plan.merchant);
  assert.equal(tx.signatures.length,1);
  assert.ok(Keypair.fromPublicKey(plan.merchant).verify(tx.hash(),tx.signatures[0]!.signature));
  assert.equal(tx.operations.length,1);
  const op=tx.operations[0]!;
  assert.equal(op.type,"invokeHostFunction");
  assert.equal(op.func.type,"hostFunctionTypeInvokeContract");
  const call=op.func.invokeContract;
  assert.ok(call.contractAddress.equals(plan.vault.address().toScAddress()));
  assert.equal(call.functionName.toString(),"register_many");
  assert.equal(call.args.length,1);
  assert.ok(call.args[0]!.equals(xdr.ScVal.scvVec(items.map(item=>item.terms))));
  const hash=Buffer.from(tx.hash()).toString("hex");
  await q("insert into paytag.registration(scope,hash,manifest) values($1,$2,$3) on conflict do nothing",
    [scope,hash,JSON.stringify(items.map(item=>item.entry))]);
  return hash;
}

export async function manifests(q:Query,ctx:Context,hash?:string) {
  const records=await q<{manifest:DraftInput[];hash:string}>(
    "select manifest,hash from paytag.registration where scope=$1 and "+(hash?"hash=$2":"confirmed"),
    hash?[ctx.scope,hash]:[ctx.scope]);
  return records.flatMap(row=>customInvoices(ctx.plan.vault.contractId(),row.manifest)
    .map(item=>({...item,registration:row.hash})));
}
