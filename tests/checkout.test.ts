import assert from "node:assert/strict";
import {test} from "node:test";
import {payment,liveLimit,type Fee} from "../packages/stellar/src/checkout.ts";
import {readFileSync} from "node:fs";

test("private checkout covers measured sizes and rejects invalid selections",()=>{
  assert.equal(liveLimit,5);
  const trials=readFileSync("docs/gate1-measurements.jsonl","utf8").trim().split("\n").map(line=>JSON.parse(line));
  const rows=Array.from({length:6},(_,i)=>({route:String(i+1),label:"Fee",ref:String(i),w:"",units:"10000000",due:"2027-01-15T12:00:00Z"}));
  const select=(items:Fee[])=>payment("customer",items,"ab".repeat(32),1700000000n);
  for(let size=1;size<=5;size++){
    const samples=trials.filter(t=>t.size===size);
    assert.deepEqual(samples.map(t=>t.round),[1,2,3]);
    assert.ok(samples.every(t=>t.contractEvents===size*2+1 && BigInt(t.feeStroops)<=1000000n));
    assert.equal(select(rows.slice(0,size)).lines.length,size);
  }
  const first=rows[0]!;
  for(const invalid of [[],rows,[first,first],[{...first,hash:"paid"}],[{...first,due:"invalid"}],[{...first,due:"2020-01-01"}]])
    assert.throws(()=>select(invalid),/open, unexpired/);
});

import {customInvoices} from "../packages/stellar/src/custom.ts";
import {gateVault} from "../packages/stellar/src/gate-payment.ts";
import {decodeRoute} from "../packages/stellar/src/routes.ts";

test("custom drafts validate exact amounts, future dates, unique tags and signed groups",()=>{
  const now=Date.UTC(2026,11,20);
  const valid={label:"Studio",amount:"0.25",date:"2027-04-30",route:"123"};
  const make=(changes:Partial<typeof valid>={})=>customInvoices(gateVault,[{...valid,...changes}],now)[0]!;
  const row=make();
  assert.equal(row.units,2500000n);
  assert.equal(decodeRoute(gateVault,row.fee.w),"123");
  for (const bad of [{label:"  "},{label:"x".repeat(65)},{date:""},{date:"2027-02-30"},{date:"2020-01-01"},
    {amount:"0"},{amount:"-1"},{amount:"0.00000001"},{amount:"1e4"},{route:"0"}]) assert.throws(()=>make(bad));
  assert.throws(()=>customInvoices(gateVault,[]));
  assert.throws(()=>customInvoices(gateVault,[valid,valid]));
  assert.throws(()=>customInvoices(gateVault,Array.from({length:6},(_,i)=>({...valid,route:String(i+1)}))));
  assert.ok(!row.terms.equals(make({label:"Other"}).terms));
  const pair=customInvoices(gateVault,[valid,{...valid,route:"124"}]);
  const rows=pair.map(item=>({...item.fee,registration:"a".repeat(64)}));
  const call=()=>payment("customer",rows,"ab".repeat(32),BigInt(now/1000));
  assert.equal(call().lines.length,2);
  rows[1]!.registration="b".repeat(64);
  assert.throws(call);
});
