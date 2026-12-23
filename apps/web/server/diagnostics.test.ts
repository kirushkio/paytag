import {test} from "node:test";
import assert from "node:assert/strict";
import {hostedOptions} from "./database.ts";
import {safeFailure} from "./diagnostics.ts";

const host="aws-1-eu-west-1.pooler.supabase.com";
const user="postgres.wbxgrwezwfszfbcfpfgz";
const canary="SYNTHETIC_MARKER@:/?#%";
const uri="postgresql://"+user+":"+encodeURIComponent(canary)+"@"+host+":5432/postgres";

test("Supabase session pooler pins verified TLS and decodes the password exactly once",()=>{
  const opts=hostedOptions(uri+"?sslmode=require&host=ignored");
  assert.equal(opts.host,host);
  assert.equal(opts.username,user);
  assert.equal(opts.password,canary);
  assert.equal(opts.port,5432);
  assert.equal(opts.prepare,false);
  assert.deepEqual(opts.ssl,{rejectUnauthorized:true,servername:host});
  assert.throws(()=>hostedOptions(uri.replace(":5432",":6543")),/PAYTAG_MODE/);
  assert.throws(()=>hostedOptions(uri+"?sslmode=disable"),/PAYTAG_MODE/);
  assert.throws(()=>hostedOptions(uri.replace(user,"postgres")),/PAYTAG_PROJECT/);
  assert.throws(()=>hostedOptions(uri.replace(encodeURIComponent(canary),"[YOUR-DATABASE-PASSWORD]")),/PAYTAG_URI/);
});

test("driver input, nested causes, SQL, credentials and unknown codes stay out of diagnostics",()=>{
  for(const [code,expected] of [["28P01","AUTH"],["42501","PRIVILEGE"],["ECONNREFUSED","NETWORK"],
    ["SELF_SIGNED_CERT_IN_CHAIN","TLS"],["ENOTFOUND","HOST"],[canary,""]]){
    const cause=Object.assign(new Error(uri),{code,query:canary});
    const error=safeFailure("CONNECT",new Error(canary,{cause}));
    assert.ok(error.message.startsWith("[PAYTAG_CONNECT"+(expected?"_"+expected:"")+"]"));
    assert.doesNotMatch(String(error.stack),/SYNTHETIC_MARKER|postgresql:|pooler.supabase.com/);
    assert.equal(error.cause,undefined);
  }
});
