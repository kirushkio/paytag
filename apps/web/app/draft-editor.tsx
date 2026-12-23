import {useState} from "react";
import {Plus,Trash2} from "lucide-react";
import {customInvoices,type DraftInput} from "../../../packages/stellar/src/custom";
import {newRoute} from "../../../packages/stellar/src/routes";
import {formatAmount} from "../../../packages/domain/src/money";
import {InvoiceBoard} from "./invoice-ui";

type Props={
  vault:string; drafts:DraftInput[]; change:(rows:DraftInput[])=>void;
  busy?:boolean; samples?:DraftInput[]; register:()=>void;
};

export function DraftEditor({vault,drafts,change,busy,samples,register}:Props) {
  const [error,setError]=useState("");
  const rows=drafts.length ? customInvoices(vault,drafts) : [];
  const total=formatAmount(rows.reduce((n,row)=>n+row.units,0n));
  return <section className="panel editor">
    <div className="editorHeading"><h2>Create Invoice <span>{rows.length} / 5</span></h2>
      {samples && !rows.length && <button className="link" onClick={()=>{setError("");change(samples);}}>Load 5 examples</button>}
    </div>
    <p>{samples ? "Practice with your own labels or load sample fees." :
      "For the configured Testnet Customer. Drafts stay in this tab until registration."} Due dates end at 23:59 UTC.</p>
    <form className="draftForm" onSubmit={e=>{
      e.preventDefault();
      if (busy || drafts.length>=5) return;
      const data=new FormData(e.currentTarget);
      try {
        const next=customInvoices(vault,[...drafts,{
          label:String(data.get("label")),amount:String(data.get("amount")),date:String(data.get("date")),
          route:newRoute(new Set(drafts.map(d=>d.route)))
        }],Date.now());
        change(next.map(row=>row.entry));
        setError("");
        e.currentTarget.reset();
      } catch (err) { setError(err instanceof Error ? err.message : "Check invoice details."); }
    }}>
      <label>Invoice name<input autoComplete="off" name="label" placeholder="e.g. Library" maxLength={64} required/></label>
      <label>Amount (USDC)<input name="amount" inputMode="decimal" placeholder="0.50" required/></label>
      <label>Due date<input type="date" name="date" required/></label>
      <button className="link addDraft" disabled={busy || rows.length>=5}><Plus size={16}/>Add Invoice</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {rows.length>0 && <InvoiceBoard rows={rows.map(row=>({...row.fee,status:"Draft"}))}/>}
    <div className="editorFooter">
      <div><strong>{total} USDC</strong><p>{samples?"Simulated registration":"One Merchant approval · No USDC transfer"}</p></div>
      {!!rows.length && <button className="link" disabled={busy} onClick={()=>{change(drafts.slice(0,-1));setError("");}}>
        <Trash2 size={15}/>Remove last</button>}
      <button className="primary" disabled={!rows.length || busy} onClick={register}>Register Invoices</button>
    </div>
    <div className="vaultAddress"><span>{samples?"Demo Soroban vault":"Soroban vault"}</span><code>{vault}</code></div>
  </section>;
}
