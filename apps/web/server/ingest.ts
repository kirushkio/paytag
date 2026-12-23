import {safeFailure,type Stage} from "./diagnostics.ts";
import assert from "node:assert/strict";
import {rpc,scValToNative,StrKey,Transaction,xdr} from "@stellar/stellar-sdk";
import {gateVault} from "../../../packages/stellar/src/gate-payment.ts";
import {TESTNET} from "../../../packages/stellar/src/network.ts";
import {inspectVault, read} from "../../../packages/stellar/src/deployment.ts";
import {sets,invoices,type InvoiceSet} from "../../../packages/stellar/src/registration.ts";
import type {Database,Query} from "./database.ts";
import {collect} from "./pages.ts";
import {reconcile} from "./ledger.ts";
import {manifests} from "./registration.ts";
import type {Fee} from "../../../packages/stellar/src/checkout.ts";
import {context,list,post} from "./statement.ts";

type Context = ReturnType<typeof context>;
const server = new rpc.Server(TESTNET.rpc,{timeout:20000});
const first = 6395435;
const hex = (bytes:Uint8Array) => Buffer.from(bytes).toString("hex");
const native = (v:xdr.ScVal) => scValToNative(v);
const topics = (e:xdr.ContractEvent) => e.body.v0.topics.map(native);
const emitter = (e:xdr.ContractEvent) => StrKey.encodeContract(e.contractId!.value);

export async function applyOutflow(q:Query,scope:string, hash:string,ledger:number,
  events:xdr.ContractEvent[],payer:string,treasury:string) {
  assert.equal(events.length,2);
  const [transfer,event]=events as [xdr.ContractEvent,xdr.ContractEvent];
  assert.equal(emitter(transfer),TESTNET.token);
  assert.equal(emitter(event),gateVault);
  const [kind,schema,action] = topics(event);
  assert.ok(kind==="refunded" || kind==="withdrawn");
  assert.equal(schema,1);
  assert.equal(action.length,32);
  const data=native(event.body.v0.data);
  const route=String(data.key.id);
  const destination=kind==="refunded" ? payer : treasury;
  assert.equal(data.to,destination);
  assert.deepEqual(topics(transfer),["transfer",gateVault,destination,"USDC:"+TESTNET.issuer]);
  const amount=native(transfer.body.v0.data);
  if (typeof amount==="bigint") assert.equal(amount,data.units);
  else assert.deepEqual(amount,{amount:data.units});
  const [row]=await q<{intent:string; available:string; version:number; refunds:number}>(`
    select r.intent,(a.units-coalesce(sum(o.units),0))::text as available,
      count(o.action)::int+2 as version,(count(o.action) filter(where o.kind='refunded'))::int as refunds
    from paytag.allocation a join paytag.receipt r using(scope,hash)
    left join paytag.outflow o on a.scope=o.scope and a.route=o.route
    where a.scope=$1 and a.route=$2 group by r.intent,a.units`,[scope,route]);
  assert.ok(row && row.intent===hex(data.key.intent));
  assert.equal(data.allocation_version,row.version);
  if(kind==="refunded") assert.equal(data.invoice_version,3+row.refunds);
  assert.ok(typeof data.units==="bigint" && data.units>0n && data.units<=BigInt(row.available));
  await q("insert into paytag.outflow values($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [scope,hex(action),hash,route,kind,String(data.units),String(row.version),destination,String(ledger)]);
}

// A range and its financial effects commit together. No page is a commit boundary.
export async function advance(db:Database,scope:string,start:number,end:number,work:(q:Query)=>Promise<void>) {
  await db.atomic(async q=>{
    const [state]=await q("select next_ledger from paytag.checkpoint where scope=$1 for update",[scope]);
    assert.equal(state?.next_ledger,start);
    await work(q);
    await q("update paytag.checkpoint set next_ledger=$2, suspended=false, checked_at=now() where scope=$1",
      [scope,String(end)]);
  }).catch(async error=>{
    await db.query("update paytag.checkpoint set suspended=true where scope=$1 and next_ledger=$2",[scope,String(start)]);
    throw error;
  });
}

// A registration and its payment can arrive in the same checkpoint window.
// Use the manifest to decode, but expose rows only inside the verified ledger write.
function recordingRows(plan:Context["plan"], set:InvoiceSet) {
  return invoices(plan,set).map(({id,units,name,deadline},i)=>({
    route:String(id), units:String(units), label:name, ref:"REC-"+set+"0"+(i+1), due:deadline, w:""
  }));
}

export async function projectRegistration(q:Query,ctx:Context,events:xdr.ContractEvent[],hash?:string) {
  assert.ok(events.length>=1 && events.length<=5);
  const firstId = topics(events[0]!)[2];
  const recording = sets.find(set=>invoices(ctx.plan,set).some(item=>item.id===firstId));
  const custom=recording===undefined && hash ? await manifests(q,ctx,hash) : [];
  const drafts = recording===undefined ? custom : invoices(ctx.plan,recording);
  assert.equal(events.length,drafts.length);
  for(const [i,event] of events.entries()) {
    const draft=drafts[i]!;
    assert.equal(emitter(event),gateVault);
    assert.deepEqual(topics(event),["registered",1,draft.id]);
    assert.deepEqual(native(event.body.v0.data),{terms:native(draft.terms),version:1});
  }
  if (recording===undefined) {
    assert.ok(hash && custom.length);
    const confirmed=await q("update paytag.registration set confirmed=true where scope=$1 and hash=$2 and not confirmed returning hash",[ctx.scope,hash]);
    assert.equal(confirmed.length,1);
    for (const {fee} of custom) {
      await q("insert into paytag.invoice(scope,route,ref,label,units,due,registration) values($1,$2,$3,$4,$5,$6,$7)",
        [ctx.scope,fee.route,fee.ref,fee.label,fee.units,fee.due,hash]);
    }
    return;
  }
  if (!recording) return;
  for(const row of recordingRows(ctx.plan,recording)) {
    await q("insert into paytag.invoice(scope,route,ref,label,units,due) values($1,$2,$3,$4,$5,$6)",
      [ctx.scope,row.route,row.ref,row.label,row.units,row.due]);
  }
}

async function verifyGroup(group:rpc.Api.EventResponse[],ctx:Context,db:Database,staged:Fee[]) {
  const {txHash:hash,ledger,transactionIndex}=group[0]!;
  const result=await server.getTransaction(hash);
  assert.equal(result.status,"SUCCESS");
  assert.equal(result.ledger,ledger);
  assert.equal(result.applicationOrder,transactionIndex);
  const tx=new Transaction(result.envelopeXdr.toXdr("base64"),TESTNET.passphrase);
  assert.equal(hex(tx.hash()),hash);
  const events=result.events.contractEventsXdr.flat().filter(e=>e.type.name==="contract");
  const vaultEvents=events.filter(e=>emitter(e)===gateVault);
  assert.equal(vaultEvents.length,group.length);
  const kind=topics(vaultEvents.at(-1)!)[0];
  const indexed=(await collect(server,ledger,ledger+1,[gateVault,TESTNET.token])).filter(e=>e.txHash===hash);
  assert.equal(indexed.length,events.length);
  assert.deepEqual(indexed.filter(e=>e.contractId?.contractId()===gateVault).map(e=>e.id),group.map(e=>e.id));
  const records=events.map((event,i)=>{
    const e=indexed[i]!;
    assert.equal(e.contractId!.contractId(),emitter(event));
    assert.equal(e.transactionIndex,transactionIndex);
    assert.ok(event.body.v0.equals(new xdr.ContractEventV0({topics:e.topic,data:e.value})));
    return [ctx.scope,e.id,String(ledger),hash,event.toXdr("base64")];
  });
  if (kind==="registered") {
    const custom=await manifests(db.query,ctx,hash);
    staged.push(...custom.map(item=>({...item.fee,registration:hash})));
  }
  const fees=[...await list(db,ctx.scope),...staged];
  for (const set of sets.slice(1)) {
    fees.push(...recordingRows(ctx.plan,set).filter(row=>!fees.some(f=>f.route===row.route)));
  }
  const proof=kind==="batch_paid" ? await reconcile(hash,ctx.payer,fees.map(f=>({...f,hash:undefined}))) : null;
  return async (q:Query)=>{
    for(const record of records) await q("insert into paytag.evidence values($1,$2,$3,$4,$5)",record);
    if (kind==="batch_paid") {
      assert.ok(proof && typeof proof!=="string");
      await post({...db,atomic:work=>work(q)},ctx.scope,proof);
    } else if(kind==="registered") {
      assert.equal(tx.source,ctx.plan.merchant);
      assert.equal(tx.operations.length,1);
      const op=tx.operations[0]!;
      assert.equal(op.type,"invokeHostFunction");
      assert.equal(op.func.type,"hostFunctionTypeInvokeContract");
      assert.equal(op.func.invokeContract.functionName.toString(),"register_many");
      await projectRegistration(q,ctx,events,hash);
    } else {
      assert.equal(tx.source,ctx.plan.merchant);
      await applyOutflow(q,ctx.scope,hash,ledger,events,ctx.payer,ctx.plan.treasury);
    }
  };
}

async function audit(q:Query,ctx:Context) {
  const missing = await q(`select r.hash from paytag.receipt r
    left join paytag.evidence b on b.event_id=r.batch_event and b.scope=r.scope and b.hash=r.hash
    left join paytag.allocation a on a.scope=r.scope and a.hash=r.hash
    left join paytag.evidence t on t.event_id=a.transfer_event and t.scope=r.scope and t.hash=r.hash
    left join paytag.evidence v on v.event_id=a.allocation_event and v.scope=r.scope and v.hash=r.hash
    where r.scope=$1 and (b.event_id is null or t.event_id is null or v.event_id is null)`,[ctx.scope]);
  assert.equal(missing.length,0);
  const rows=await q<{route:string; intent:string; units:string; refunded:string; withdrawn:string}>(`
    select a.route,r.intent,a.units::text,
      coalesce(sum(o.units) filter(where o.kind='refunded'),0)::text refunded,
      coalesce(sum(o.units) filter(where o.kind='withdrawn'),0)::text withdrawn
    from paytag.allocation a join paytag.receipt r using(scope,hash)
    left join paytag.outflow o on a.scope=o.scope and a.route=o.route
    where a.scope=$1 group by a.route,r.intent,a.units`,[ctx.scope]);
  const get=async (name:string,...args:xdr.ScVal[])=>native(await read(server,ctx.plan,ctx.plan.vault.call(name,...args)));
  const held=rows.reduce((n,r)=>n+BigInt(r.units)-BigInt(r.refunded)-BigInt(r.withdrawn),0n);
  const [managed,balance]=await Promise.all([get("get_managed_held"),get("get_vault_balance")]);
  assert.equal(managed,held);
  assert.equal(balance,held);
  const custom=await manifests(q,ctx);
  const stored=await q<{route:string;units:string;label:string;ref:string;due:string;registration:string|null}>(
    "select route,units::text,label,ref,due,registration from paytag.invoice where scope=$1",[ctx.scope]);
  const catalog=stored.filter(row=>!row.registration);
  assert.equal(stored.length,catalog.length+custom.length);
  for(const {fee,registration} of custom) {
    const row=stored.find(r=>r.route===fee.route);
    assert.ok(row && row.registration===registration);
    assert.deepEqual([row.label,row.ref,row.units,+new Date(row.due)],[fee.label,fee.ref,fee.units,Date.parse(fee.due)]);
  }
  const recording=sets.slice(1).flatMap(set=>invoices(ctx.plan,set));
  assert.ok(sets.some(set=>catalog.length === (set+1)*5));
  const expected = sets.slice(0,catalog.length/5).flatMap(set=>invoices(ctx.plan,set));
  assert.deepEqual(new Set(catalog.map(f=>f.route)),new Set(expected.map(f=>String(f.id))));
  const items=[...invoices(ctx.plan),...recording,...custom];
  // Bound parallel RPC calls as the merchant adds more batches.
  for(let i=0;i<items.length;i+=10) await Promise.all(items.slice(i,i+10).map(async item=>{
    const row=rows.find(r=>r.route===String(item.id));
    const id=xdr.ScVal.scvU64(item.id);
    const invoice=await get("get_invoice",id);
    if (!stored.some(f=>f.route===String(item.id))) {
      assert.ok(recording.some(d=>d.id===item.id) && invoice==null && !row);
      return;
    }
    assert.deepEqual(invoice.terms,native(item.terms));
    assert.equal(invoice.cancelled,false);
    assert.equal(invoice.gross,BigInt(row?.units??0));
    assert.equal(invoice.refunded,BigInt(row?.refunded??0));
    if (!row) return;
    const key=xdr.ScVal.scvMap([new xdr.ScMapEntry({key:xdr.ScVal.scvSymbol("id"),val:id}),
      new xdr.ScMapEntry({key:xdr.ScVal.scvSymbol("intent"),val:xdr.ScVal.scvBytes(Buffer.from(row.intent,"hex"))})]);
    const a=await get("get_payment_allocation",key);
    assert.equal(a.payer,ctx.payer);
    assert.deepEqual([a.gross,a.refunded,a.withdrawn],[BigInt(row.units),BigInt(row.refunded),BigInt(row.withdrawn)]);
  }));
}

export async function ingest(db:Database,ctx:Context,strict=false) {
  const {scope,plan}=ctx;
  await db.query("insert into paytag.checkpoint(scope,next_ledger) values($1,$2) on conflict do nothing",[scope,String(first)]);
  const [state]=await db.query<{next_ledger:number}>("select next_ledger from paytag.checkpoint where scope=$1",[scope]);
  const start=state!.next_ledger;
  let stage:Stage="HEALTH";
  try {
    const health=await server.getHealth();
    assert.equal(health.status,"healthy");
    stage="GAP";
    assert.ok(start>=health.oldestLedger && start<=health.latestLedger+1,"Retention gap or reset");
    stage="CONTRACT";
    assert.equal(await inspectVault(server,plan),"verified");
    stage="PAGES";
    const end=health.latestLedger+1;
    const groups=new Map<string,rpc.Api.EventResponse[]>();
    for(let i=start;i<end;i+=9000) {
      for(const event of await collect(server,i,Math.min(end,i+9000),[gateVault])) {
        if(!groups.has(event.txHash)) groups.set(event.txHash,[]);
        groups.get(event.txHash)!.push(event);
      }
    }
    if(start===first) assert.ok(groups.has("9ea8a36d689e7da90ab2e7e7d2af1a6f709171153225a953e8d94316e92e5bf7"));
    if(start<=6395564 && end>6395564) assert.ok(groups.has("9cfa9ea34f6cc6b756dae0520088fd1df92e36911f4995b80cdeaf92bd05e24d"));
    if(start<=6400645 && end>6400645) assert.ok(groups.has("125ddbdd0ca1aac057457f341c992dd7fc77f8ebd2d77ab4748129411fdfd6e7"));
    if(start<=6400979 && end>6400979) assert.ok(groups.has("9ee69d92f2f87f379b9d8cf3881f9ace0dd1158345a47e4ecc58a1cb61176f0c"));
    stage="PROOF";
    const writes: Array<(q:Query)=>Promise<void>>=[];
    const staged:Fee[]=[];
    for(const group of groups.values()) writes.push(await verifyGroup(group,ctx,db,staged));
    stage="PROJECTION";
    await advance(db,scope,start,end,async q=>{
      for(const write of writes) await write(q);
      stage="AUDIT";
      await audit(q,ctx);
      stage="PROJECTION";
    });
    return true;
  } catch (error) {
    await db.query("update paytag.checkpoint set suspended=true where scope=$1 and next_ledger=$2",[scope,String(start)]);
    if (strict) throw safeFailure(stage,error);
    return false;
  }
}
