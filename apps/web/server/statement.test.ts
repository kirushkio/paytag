import {test} from "node:test";
import assert from "node:assert/strict";
import {connect} from "./database.ts";
import {list,post} from "./statement.ts";

test("private receipts are scoped, atomic, idempotent and clear only the matching attempt", async () => {
  const db = await connect(undefined,"memory://");
  try {
    const scope = "test";
    const hash = "a".repeat(64);
    const proof = {hash, ledger:1, intent:"b".repeat(64), paidAt:new Date().toISOString(), batch:"event-4",
      total:"20000000",pairs:["1","2"].map(route=>({route,units:"10000000",transferEvent:"transfer-"+route,
        allocationEvent:"allocation-"+route}))};
    await db.query("insert into paytag.attempt values($1,$2,100)",[scope,hash]);
    for (const id of ["1","2"]) {
      await db.query("insert into paytag.invoice values($1,$2,$3,'Example',10000000,now())",[scope,id,"fee"+id]);
    }
    const bad = structuredClone(proof);
    bad.pairs[1]!.units = "1";
    await assert.rejects(post(db,scope,bad));
    assert.equal((await db.query("select * from paytag.receipt")).length,0);
    assert.equal((await db.query("select * from paytag.allocation")).length,0);
    assert.equal((await db.query("select * from paytag.attempt")).length,1);
    await post(db,scope,proof);
    await post(db,scope,proof);
    assert.equal((await db.query("select * from paytag.attempt")).length,0);
    assert.equal((await db.query("select * from paytag.receipt")).length,1);
    assert.equal((await list(db,scope)).filter(f=>f.hash===hash).length,2);
    assert.equal((await list(db,"another")).length,0);
    await assert.rejects(post(db,scope,{...proof,hash:"c".repeat(64),intent:"d".repeat(64),batch:"new"}));
    assert.equal((await db.query("select * from paytag.receipt")).length,1);
    await db.query("create role anonymous_viewer");
    await db.query("set role anonymous_viewer");
    await assert.rejects(db.query("select * from paytag.invoice"),/permission denied/);
  } finally { await db.close(); }
});
