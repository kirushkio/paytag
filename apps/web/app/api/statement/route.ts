import { NextRequest, NextResponse } from "next/server";
import { Keypair, Transaction } from "@stellar/stellar-sdk";
import { TESTNET } from "../../../../../packages/stellar/src/network";
import { database } from "../../../server/database";
import { context, digest, nonce, statement, list } from "../../../server/statement";
import {saveRegistration} from "../../../server/registration";
import { decode } from "../../../server/ledger";

export const runtime = "nodejs";

const json = (data: object, status = 200) => NextResponse.json(data, {
  status, headers: {"Cache-Control": "private, no-store"},
});
const denied = () => json({error: "Unlock the private statement with the selected wallet."}, 401);
const hex = /^[a-f0-9]{64}$/;

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin || origin === "null" || request.headers.get("sec-fetch-site") === "cross-site" ||
      !request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length")) > 32000) return json({error: "Invalid request."}, 403);
  const secure = origin.startsWith("https://");
  const cookie = {httpOnly: true, sameSite: "strict" as const, secure, path: "/api/statement"};
  try {
    const body = await request.json();
    const ctx = context();
    const {payer, scope} = ctx;
    const db = await database();
    const query = db.query;
    if (body.action==="manifest") {
      try {
        const hash=await saveRegistration(query,ctx,body.rows,body.signed);
        return json({hash});
      } catch { return json({error:"Registration details could not be verified or saved. Nothing submitted."},409); }
    }
    const role=body.role ?? "Customer";
    if (!["Customer","Merchant","Treasury"].includes(role)) return denied();
    const address=role==="Merchant" ? ctx.plan.merchant : role==="Treasury" ? ctx.plan.treasury : payer;
    const name="paytag_"+role.toLowerCase();
    const accessScope=role==="Customer" ? scope : scope+"/"+role;
    const message = (challenge: string) =>
      "PayTag Batch · View private Testnet invoices and receipts\n" + origin +
      "\n"+role+" " + address + "\nNo payment authorized.\nChallenge " + challenge;
    if (body.action === "challenge") {
      const challenge = nonce();
      await query("delete from paytag.access where expires <= now()");
      await query("insert into paytag.access values($1,$2,'challenge',now()+interval '3 minutes')",
        [digest(challenge),accessScope]);
      const response = json({message: message(challenge)});
      response.cookies.set(name, challenge, {...cookie, maxAge: 180});
      return response;
    }
    const token = request.cookies.get(name)?.value;
    if (!token || !hex.test(token)) return denied();
    const args = [digest(token),accessScope];
    if (body.action === "unlock") {
      const signature = Buffer.from(body.signature || "", "base64");
      if (signature.length !== 64 || !Keypair.fromPublicKey(address).verifyMessage(message(token),signature)) return denied();
      const used = await query(`delete from paytag.access where digest=$1 and scope=$2
        and kind='challenge' and expires>now() returning digest`,args);
      if (!used.length) return denied();
      const session = nonce();
      await query("insert into paytag.access values($1,$2,'session',now()+interval '15 minutes')",
        [digest(session),accessScope]);
      const response = json({ok: true});
      response.cookies.set(name,session,{...cookie,maxAge:900});
      return response;
    }
    if (body.action === "lock") {
      await query("delete from paytag.access where digest=$1 and scope=$2",args);
      const response = json({ok:true});
      response.cookies.set(name,"",{...cookie,maxAge:0});
      return response;
    }
    const valid = await query(`select 1 from paytag.access where digest=$1 and scope=$2
      and kind='session' and expires>now()`,args);
    if (!valid.length) return denied();
    if (role!=="Customer") {
      if (body.action!=="read" || body.hash) return denied();
      const {ingest}=await import("../../../server/ingest");
      if (!await ingest(db,ctx)) return json({error:"Verification incomplete. Refresh the board."},409);
      return json({fees:await list(db,scope),local:!process.env.DATABASE_URL});
    }
    if (body.action === "reserve") {
      const {ingest} = await import("../../../server/ingest");
      if (!await ingest(db,ctx)) return json({error:"Evidence incomplete. Checkout paused."},409);
      // Persist only the unsigned hash, before the browser broadcasts anything.
      const tx = new Transaction(body.unsigned, TESTNET.passphrase);
      const call = decode(tx, payer, await list(db, scope));
      const expiry = Number(tx.timeBounds!.maxTime);
      const now = Date.now()/1000;
      if (tx.signatures.length || expiry <= now || Number(call.until) > now+300) return json({error:"Quote expired."},409);
      const hash = Buffer.from(tx.hash()).toString("hex");
      const saved = await query(`insert into paytag.attempt(scope,hash,until_epoch)
        select $1,$2,$3 from paytag.checkpoint where scope=$1 and not suspended on conflict(scope) do nothing returning hash`,[scope,hash,String(expiry)]);
      return saved.length ? json({hash}) : json({error:"Refresh to check the pending payment."},409);
    }
    if (body.action === "read" && (!body.hash || hex.test(body.hash))) {
      return json(await statement(db,ctx,body.hash || undefined));
    }
    return json({error:"Invalid request."},400);
  } catch {
    return json({error:"Could not verify the private statement. Refresh before trying another payment."},503);
  }
}
