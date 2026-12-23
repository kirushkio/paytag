import {Client} from "pg";
import {X509Certificate} from "node:crypto";
import {test} from "node:test";
import assert from "node:assert/strict";
import {hostedOptions} from "./database.ts";
import {safeFailure} from "./diagnostics.ts";

const host="aws-1-eu-west-1.pooler.supabase.com";
const user="postgres.wbxgrwezwfszfbcfpfgz";
const canary="SYNTHETIC_MARKER@:/?#%";
const uri="postgresql://"+user+":"+encodeURIComponent(canary)+"@"+host+":5432/postgres";

test("Supabase session pooler pins verified TLS and decodes the password exactly once",()=>{
  const opts=hostedOptions(uri+"?sslmode=require&sslrootcert=/missing.crt&host=ignored");
  assert.equal(opts.host,host);
  assert.equal(opts.user,user);
  assert.equal(opts.password,canary);
  assert.equal(opts.port,5432);
  assert.ok(!("connectionString" in opts));
  const client = new Client(opts);
  assert.deepEqual(client.ssl, opts.ssl);
  assert.equal(opts.ssl.rejectUnauthorized, true);
  assert.equal(opts.ssl.servername, host);
  const cert = new X509Certificate(opts.ssl.ca[0]);
  assert.ok(cert.ca && cert.verify(cert.publicKey));
  assert.equal(cert.fingerprint256, "80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA");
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
