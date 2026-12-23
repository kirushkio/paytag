import {useEffect,useState} from "react";
import {Transaction,rpc,xdr} from "@stellar/stellar-sdk";
import {customInvoices,type DraftInput} from "../../../packages/stellar/src/custom";
import {deployment,inspectVault,read} from "../../../packages/stellar/src/deployment";
import {invoiceStatus,prepareDrafts} from "../../../packages/stellar/src/registration";
import {gateVault} from "../../../packages/stellar/src/gate-payment";
import {TESTNET} from "../../../packages/stellar/src/network";
import {checkWallet,verifySigned} from "./trustline";
import {DraftEditor} from "./draft-editor";
import {InvoiceBoard} from "./invoice-ui";
import type {Wallets} from "./trustline-panel";

const server=new rpc.Server(TESTNET.rpc,{timeout:20000});
const pendingKey="paytag:testnet:"+gateVault+":custom";
type Attempt={hash:string;until:number};

export function Merchant({wallets,release,busy,setBusy}:{
  wallets:Wallets; release:string;busy:boolean;setBusy:(active:boolean)=>void;
}) {
  const [drafts,change]=useState<DraftInput[]>([]);
  const [notice,show]=useState("");
  const [attempt,setAttempt]=useState<Attempt>();
  const [confirmed,setConfirmed]=useState<{hash:string;ledger:number}>();
  useEffect(()=>{
    const stored=localStorage.getItem(pendingKey);
    if (!stored) return;
    try {
      const record=JSON.parse(stored);
      if (!/^[0-9a-f]{64}$/.test(record.hash) || !Number.isSafeInteger(record.until)) throw new Error();
      setAttempt(record);
    } catch { show("Invalid saved registration. Unlock the private board to verify your invoices."); }
  },[]);
  const plan=()=>deployment(wallets.Merchant,wallets.Treasury,Uint8Array.from(atob(release),c=>c.charCodeAt(0)));

  async function confirm(saved:Attempt) {
    show("Checking registration on Stellar Testnet…");
    for (let i=0;i<10;i++) {
      const result=await server.getTransaction(saved.hash);
      if (result.status==="FAILED" || (result.status==="NOT_FOUND" && result.latestLedgerCloseTime>saved.until &&
          result.oldestLedgerCloseTime<saved.until-180)) {
        localStorage.removeItem(pendingKey);
        setAttempt(undefined);
        show("Registration failed or expired. Check the private board before retrying.");
        return;
      }
      if (result.status==="SUCCESS") {
        const p=plan();
        const tx=new Transaction(result.envelopeXdr.toXdr("base64"),TESTNET.passphrase);
        const op=tx.operations[0];
        const digest=Array.from(tx.hash(),byte=>byte.toString(16).padStart(2,"0")).join("");
        if (saved.hash!==digest || tx.source!==p.merchant || tx.operations.length!==1 ||
            op?.type!=="invokeHostFunction" || op.func.type!=="hostFunctionTypeInvokeContract" ||
            !op.func.invokeContract.contractAddress.equals(p.vault.address().toScAddress()) ||
            op.func.invokeContract.functionName.toString()!=="register_many")
          throw new Error("Unexpected registration.");
        const items=drafts.length ? customInvoices(gateVault,drafts) : [];
        if (items.length && !op.func.invokeContract.args[0]?.equals(xdr.ScVal.scvVec(items.map(item=>item.terms))))
          throw new Error("Registration terms mismatch.");
        const statuses=await Promise.all(items.map(async item=>invoiceStatus(item,
          await read(server,p,p.vault.call("get_invoice",xdr.ScVal.scvU64(item.id))),Date.now())));
        if (statuses.some(status=>status!=="Open")) change([]);
        setConfirmed({hash:saved.hash,ledger:result.ledger});
        localStorage.removeItem(pendingKey);
        setAttempt(undefined);
        show("Registration verified. Switch to Customer or unlock the board for the latest status.");
        return;
      }
      await new Promise(resolve=>setTimeout(resolve,1800));
    }
    show("Confirmation pending. Check the original registration before trying again.");
  }

  async function register() {
    if (busy) return;
    setBusy(true);
    try {
      if (attempt) return await confirm(attempt);
      const p=plan();
      const items=customInvoices(gateVault,drafts,Date.now());
      show("Verifying the Testnet vault and simulating registration…");
      if (p.vault.contractId()!==gateVault || await inspectVault(server,p)!=="verified")
        throw new Error("Could not verify the Testnet vault.");
      const tx=await prepareDrafts(server,p,items);
      const wallet=await checkWallet(p.merchant,true);
      if (localStorage.getItem(pendingKey)) throw new Error("Refresh to check the previous registration.");
      show("Approve one register_many in Varial · Max fee "+(Number(tx.fee)/1e7).toFixed(7)+" test XLM. No USDC moves.");
      const signed=await wallet.signTransaction(tx.toXdr(),{address:p.merchant,networkPassphrase:TESTNET.passphrase});
      if (signed.error || !signed.signedTxXdr || (signed.signerAddress && signed.signerAddress!==p.merchant))
        throw new Error("Registration signature cancelled or invalid.");
      const hash=verifySigned(tx,signed.signedTxXdr);
      await checkWallet(p.merchant,false);
      // Store the authenticated description first. No signed envelope is retained by the API.
      const response=await fetch("/api/statement",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"manifest",signed:signed.signedTxXdr,rows:drafts})});
      if (!response.ok || (await response.json()).hash!==hash)
        throw new Error("Unable to save private invoice details. No submission made.");
      const saved={hash,until:Number(tx.timeBounds!.maxTime)};
      if (localStorage.getItem(pendingKey)) throw new Error("Refresh to check the previous registration.");
      localStorage.setItem(pendingKey,JSON.stringify(saved));
      setAttempt(saved);
      const sent=await server.sendTransaction(new Transaction(signed.signedTxXdr,TESTNET.passphrase));
      if (sent.hash!==hash) throw new Error("Registration response mismatch. Verify the original hash.");
      await confirm(saved);
    } catch (error) {
      show(localStorage.getItem(pendingKey) ? "Confirmation uncertain. Check the saved registration hash." :
        error instanceof Error ? error.message.slice(0,180) : "Unable to verify registration.");
    } finally {setBusy(false);}
  }

  return <>
    {!confirmed && !attempt && <DraftEditor vault={gateVault} drafts={drafts} change={change} busy={busy} register={register}/>}
    {(notice || attempt || confirmed) && <section className="panel editor">
      <p role="status">{notice}</p>
      {attempt && <><code>{attempt.hash}</code><button className="link" disabled={busy} onClick={register}>Check registration</button></>}
      {confirmed && <>
        <h2>Registration · Ledger {confirmed.ledger}</h2><code>{confirmed.hash}</code>
        {!!drafts.length && <InvoiceBoard rows={customInvoices(gateVault,drafts).map(row=>({...row.fee,status:"Open"}))}/>}
        <button className="link" onClick={()=>{change([]);setConfirmed(undefined);show("");}}>Create another batch</button>
      </>}
    </section>}
  </>;
}
