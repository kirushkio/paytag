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
