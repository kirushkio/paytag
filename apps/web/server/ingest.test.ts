import {Contract} from "@stellar/stellar-sdk";
import {invoices} from "../../../packages/stellar/src/registration.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {Address, nativeToScVal, rpc, xdr} from "@stellar/stellar-sdk";
import {connect} from "./database.ts";
import {collect} from "./pages.ts";
import {advance,applyOutflow,projectRegistration} from "./ingest.ts";
import {post,list,seed,type context} from "./statement.ts";
import archive from "./gate1-archive.json" with {type:"json"};
import {TESTNET} from "../../../packages/stellar/src/network.ts";
import {gateVault} from "../../../packages/stellar/src/gate-payment.ts";

test("split ledger pages stop at the exclusive end and reject missing retention or stalled cursors",async()=>{
  const ids=archive.proof.pairs.flatMap(p=>[p.transferEvent,p.allocationEvent]).concat(archive.proof.batch);
  const pages=ids.map(id=>({cursor:id,events:[{id,ledger:6395564,txHash:archive.proof.hash}]}));
  pages.push({cursor:"0027468742514442239-4294967295",events:[]});
  let index=0;
  const source={getEvents:async()=>({oldestLedger:1,latestLedger:6400000,...pages[index++]})} as unknown as rpc.Server;
  const result=await collect(source,6395564,6395565,[gateVault],1);
  assert.deepEqual(result.map(e=>e.id),ids);
  const stuck={getEvents:async()=>({oldestLedger:1,latestLedger:6400000,...pages[0]})} as unknown as rpc.Server;
  await assert.rejects(collect(stuck,6395564,6395565,[gateVault]),/Stalled/);
  await assert.rejects(collect(stuck,0,1,[gateVault]),/Retention/);
});

const sc=xdr.ScVal;
const address=(id:string)=>Address.fromString(id).toScVal();
const amount=(units:bigint)=>nativeToScVal(units,{type:"i128"});
function map(fields:Record<string,xdr.ScVal>){
  return sc.scvMap(Object.entries(fields).map(([key,val])=>new xdr.ScMapEntry({key:sc.scvSymbol(key),val})));
}
function event(contract:string,topics:xdr.ScVal[],data:xdr.ScVal){
  return new xdr.ContractEvent({ext:xdr.ExtensionPoint.v0(),contractId:new xdr.ContractId(Address.fromString(contract).toBuffer()),
    type:xdr.ContractEventType.contract,body:xdr.ContractEventBody.v0(new xdr.ContractEventV0({topics,data}))});
}
const payer="GACAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAJJHP";
const treasury="GABQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQHGPC";
function outflow(kind:string,to:string,version:number,units:bigint){
  const key=map({id:sc.scvU64(BigInt(archive.proof.pairs[0]!.route)),intent:sc.scvBytes(Buffer.from(archive.proof.intent,"hex"))});
  return [
    event(TESTNET.token,[sc.scvSymbol("transfer"),address(gateVault),address(to),sc.scvString("USDC:"+TESTNET.issuer)],amount(units)),
    event(gateVault,[sc.scvSymbol(kind),sc.scvU32(1),sc.scvBytes(Buffer.alloc(32,version))],
      map({allocation_version:sc.scvU32(version),...(kind==="refunded"?{invoice_version:sc.scvU32(3)}:{}),
        key,to:address(to),units:amount(units)}))
  ];
}

test("rollback preserves checkpoint on missing or invalid outflows, then reconciles both destinations",async()=>{
  const db=await connect(undefined,"memory://");
  try {
    const scope="fixture";
    for(const p of archive.proof.pairs) await db.query("insert into paytag.invoice values($1,$2,$2,'Test',$3,now())",[scope,p.route,p.units]);
    await post(db,scope,archive.proof);
    await db.query("insert into paytag.checkpoint(scope,next_ledger,suspended) values($1,10,false)",[scope]);
    const run=(events:xdr.ContractEvent[])=>advance(db,scope,10,11,async q=>{
      await applyOutflow(q,scope,"refund",10,outflow("refunded",payer,2,4000000n),payer,treasury);
      await applyOutflow(q,scope,"withdraw",10,events,payer,treasury);
    });
    await assert.rejects(run([]));
    await assert.rejects(run(outflow("withdrawn",payer,3,6000000n)));
    await assert.rejects(run(outflow("withdrawn",treasury,3,6000001n)));
    assert.equal((await db.query("select * from paytag.outflow")).length,0);
    assert.equal((await db.query("select next_ledger from paytag.checkpoint"))[0]!.next_ledger,10);
    assert.equal((await db.query("select suspended from paytag.checkpoint"))[0]!.suspended,true);
    await run(outflow("withdrawn",treasury,3,6000000n));
    assert.equal((await db.query("select suspended from paytag.checkpoint"))[0]!.suspended,false);
    const [row]=await list(db,scope);
    assert.equal(row!.refunded,"4000000");
    assert.equal(row!.withdrawn,"6000000");
    assert.equal((await db.query("select next_ledger from paytag.checkpoint"))[0]!.next_ledger,11);
  } finally {await db.close();}
});

test("recording rows require five verified registrations and preserve prior receipts", async()=>{
  const ctx={scope:"recording",payer,plan:{vault:new Contract(gateVault)}} as ReturnType<typeof context>;
  const drafts=invoices(ctx.plan,1);
  assert.equal(new Set([...invoices(ctx.plan),...drafts].map(d=>d.id)).size,10);
  assert.equal(drafts.reduce((sum,d)=>sum+d.units,0n),45000000n);
  const events=drafts.map(d=>event(gateVault,[sc.scvSymbol("registered"),sc.scvU32(1),sc.scvU64(d.id)],
    map({terms:d.terms,version:sc.scvU32(1)})));
  const db=await connect(undefined,"memory://");
  try {
    await seed(db,ctx);
    await post(db,ctx.scope,archive.proof);
    const original=await list(db,ctx.scope);
    const register=(items:typeof events)=>db.atomic(q=>projectRegistration(q,ctx,items));
    await assert.rejects(register(events.slice(1)));
    await assert.rejects(register([...events.slice(0,4),events[0]!]));
    assert.deepEqual(await list(db,ctx.scope),original);
    await register(events);
    await assert.rejects(register(events));
    const rows=await list(db,ctx.scope);
    assert.deepEqual(rows.slice(0,5),original);
    assert.deepEqual(rows.slice(5).map(r=>r.route),drafts.map(d=>String(d.id)));
    assert.ok(rows.slice(5).every(r=>!r.hash));
    const fresh=invoices(ctx.plan,2);
    const second=fresh.map(d=>event(gateVault,[sc.scvSymbol("registered"),sc.scvU32(1),sc.scvU64(d.id)],
      map({terms:d.terms,version:sc.scvU32(1)})));
    assert.equal(fresh.reduce((s,d)=>s+d.units,0n),40000000n);
    await assert.rejects(register([...second.slice(0,4),events[4]!]));
    assert.deepEqual(await list(db,ctx.scope),rows);
    await register(second);
    await assert.rejects(register(second));
    const full=await list(db,ctx.scope);
    assert.equal(new Set(full.map(r=>r.route)).size,15);
    assert.deepEqual(full.slice(0,10),rows);
    assert.deepEqual(full.slice(10).map(r=>r.ref),["REC-201","REC-202","REC-203","REC-204","REC-205"]);
    assert.ok(full.slice(10).every(r=>!r.hash && +new Date(r.due)===Date.parse(fresh[0]!.deadline)));
    const retake=invoices(ctx.plan,3);
    const third=retake.map(d=>event(gateVault,[sc.scvSymbol("registered"),sc.scvU32(1),sc.scvU64(d.id)],
      map({terms:d.terms,version:sc.scvU32(1)})));
    assert.equal(retake.reduce((s,d)=>s+d.units,0n),40000000n);
    await assert.rejects(register([...third.slice(0,4),second[4]!]));
    await register(third);
    await assert.rejects(register(third));
    const final=await list(db,ctx.scope);
    assert.equal(new Set(final.map(r=>r.route)).size,20);
    assert.deepEqual(final.slice(0,15),full);
    assert.deepEqual(final.slice(15).map(r=>r.ref),["REC-301","REC-302","REC-303","REC-304","REC-305"]);
  } finally {await db.close();}
});

import {Account, Keypair} from "@stellar/stellar-sdk";
import {transaction} from "../../../packages/stellar/src/deployment.ts";
import {customInvoices} from "../../../packages/stellar/src/custom.ts";
import {saveRegistration,manifests} from "./registration.ts";

test("a custom label requires the Merchant signature and the complete matching registration before checkout",async()=>{
  const merchant=Keypair.random();
  const vault=new Contract(gateVault);
  const ctx={scope:"custom",payer,plan:{merchant:merchant.publicKey(),vault}} as ReturnType<typeof context>;
  const drafts=["Music","Art"].map((label,i)=>({label,amount:"0.25",date:"2099-04-30",route:String(900+i)}));
  const rows=customInvoices(gateVault,drafts);
  const tx=transaction(new Account(merchant.publicKey(),"1"),vault.call("register_many",sc.scvVec(rows.map(r=>r.terms))));
  const db=await connect(undefined,"memory://");
  try {
    await assert.rejects(saveRegistration(db.query,ctx,drafts,tx.toXdr()));
    tx.sign(merchant);
    const changed=structuredClone(drafts);
    changed[0]!.label="Other";
    await assert.rejects(saveRegistration(db.query,ctx,changed,tx.toXdr()));
    const hash=await saveRegistration(db.query,ctx,drafts,tx.toXdr());
    assert.equal(await saveRegistration(db.query,ctx,drafts,tx.toXdr()),hash);
    assert.equal((await manifests(db.query,ctx)).length,0);
    const events=rows.map(d=>event(gateVault,[sc.scvSymbol("registered"),sc.scvU32(1),sc.scvU64(d.id)],
      map({terms:d.terms,version:sc.scvU32(1)})));
    const register=(group:typeof events,key=hash)=>db.atomic(q=>projectRegistration(q,ctx,group,key));
    await assert.rejects(register(events,"a".repeat(64)));
    await assert.rejects(register(events.slice(0,1)));
    await assert.rejects(register([...events].reverse()));
    assert.deepEqual(await list(db,ctx.scope),[]);
    await register(events);
    await assert.rejects(register(events));
    const fees=await list(db,ctx.scope);
    assert.deepEqual(fees.map(f=>f.label),["Music","Art"]);
    assert.ok(fees.every(f=>f.registration===hash && !f.hash));
    assert.equal((await manifests(db.query,ctx)).length,2);
    assert.deepEqual(await list(db,"other"),[]);
  } finally {await db.close();}
});
