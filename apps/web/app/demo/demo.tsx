"use client";

import {useEffect, useRef, useState} from "react";
import {ArrowRight, Check, CheckCircle2, ChevronDown, CircleHelp, Landmark, Layers, RotateCcw, X} from "lucide-react";
import {formatAmount, totalPayment} from "../../../../packages/domain/src/money";
import {DraftEditor} from "../draft-editor";
import {customInvoices,type DraftInput} from "../../../../packages/stellar/src/custom";
import {Brand} from "../brand";
import {icons, dueDate, InvoiceBoard, type Invoice, Route, Usdc, Waves} from "../invoice-ui";
import "./demo.css";

type Receipt = {id: string; lines: Invoice[]};
type Stage = "merchant" | "registered" | "customer" | "dashboard" | "treasury";
type View = "wallet" | "help" | "review" | "approved" | "transfers" | "allocated" | "receipt";
const mode = "Demo mode — simulated wallet.";
const progress = ["One approval received", "Tagged transfers matched", "Allocations recorded"];
const next = {approved:"transfers", transfers:"allocated", allocated:"receipt"} as const;
const sum = (rows: Invoice[]) =>
  formatAmount(rows.length ? totalPayment(rows.map(row=>BigInt(row.units))) : 0n);

function Breakdown({receipt}: {receipt: Receipt}) {
  return <div className="breakdown">
    <p>{receipt.id} · One simulated approval · {sum(receipt.lines)} USDC</p>
    <p>Simulated receipt · No on-chain hash or ledger</p>
    {receipt.lines.map((row,i)=><details key={row.w}>
      <summary><span>{row.label}<small>{row.ref} · Paid</small></span>
        <strong>{formatAmount(BigInt(row.units))} USDC</strong><ChevronDown size={16}/></summary>
      <p>Tagged transfer {i+1} · Route {row.route}</p>
      <code>{row.w}</code>
      <p>Allocated {formatAmount(BigInt(row.units))} USDC to {row.ref}</p>
    </details>)}
  </div>;
}

// No connection to a wallet, statement API or persistent ledger. The W address
// identifies the invoice even when two simulated transfers have equal values.
export default function Demo({samples,vault}: {samples: DraftInput[]; vault:string}) {
  const [drafts,change]=useState<DraftInput[]>([]);
  const invoices=drafts.length ? customInvoices(vault,drafts).map(row=>row.fee) : [];
  const [stage,setStage] = useState<Stage>("merchant");
  const [pending,setPending] = useState<Receipt>();
  function go(step:Stage) {
    setStage(step);
    window.scrollTo(0,0);
  }
  const [receipts,setReceipts] = useState<Receipt[]>([]);
  const [selected,setSelected] = useState<string[]>([]);
  const [view,setView] = useState<View>("review");
  const dialog = useRef<HTMLDialogElement>(null);
  const paid = new Set(receipts.flatMap(r=>r.lines.map(item=>item.w)));
  const open = invoices.filter(row=>!paid.has(row.w));
  const chosen = open.filter(row=>selected.includes(row.w));
  const all = open.length > 0 && chosen.length === open.length;
  const busy = view==="approved" || view==="transfers" || view==="allocated";

  useEffect(()=>{
    if (!busy || !pending) return;
    const timer = window.setTimeout(()=>{
      if (view==="allocated") {
        setReceipts(previous=>previous.some(r=>r.id===pending.id) ? previous : [pending,...previous]);
        setPending(undefined);
        setSelected([]);
        setStage("dashboard");
      }
      setView(next[view]);
    },900);
    return ()=>window.clearTimeout(timer);
  },[busy,view,pending]);

  function show(screen: View) {
    setView(screen);
    dialog.current?.showModal();
    dialog.current?.scrollTo(0,0);
  }
  function pay() {
    if (view!=="wallet" || pending || !chosen.length) return;
    // Match by W address, never by amount. Commit all matches in one state update.
    const transfers=chosen.map(({w,units})=>({to:w,units}));
    const lines=transfers.map(t=>open.find(row=>row.w===t.to && row.units===t.units));
    if (!lines.every((row): row is Invoice=>!!row) || new Set(lines).size!==chosen.length) return;
    setPending({id:"DEMO-"+(receipts.length+1),lines});
    setView("approved");
    dialog.current?.scrollTo(0,0);
  }
  function reset() {
    change([]);
    go("merchant");
    setPending(undefined);
    setReceipts([]);
    setSelected([]);
    setView("review");
  }
  const latest=receipts[0];
  const collected=receipts.flatMap(r=>r.lines);
  const merchant=stage==="merchant";
  const treasury=stage==="treasury";
  const customer=stage==="customer";
  const step = busy ? 3 : merchant ? 1 : treasury ? 4 : stage==="dashboard" ? 3 : 2;
  const title={merchant:"Merchant invoices",registered:"Unlock your statement",customer:"Choose invoices",
    dashboard:"Merchant · Payment dashboard",treasury:"Treasury overview"}[stage];
  return <>
    <header><div className="wrap bar">
      <a href="/" className="homeLink"><Brand/></a>
      <div className="tools">
        <button className="link" onClick={reset}><RotateCcw size={16}/>Reset demo</button>
        <button className="help" aria-label="Help" onClick={()=>show("help")}><CircleHelp size={19}/></button>
      </div>
    </div></header>
    <main className="wrap demo">
      <div className="intro"><div>
        <div className="college"><Landmark size={18}/>Northbridge College</div>
        <h1>{title}</h1>
        <p><b>{mode}</b> No funds move.</p>
      </div></div>
      <ol className="journey" aria-label="Demo steps">
        {["Merchant","Customer","PayTag","Treasury"].map((role,i)=>
          <li key={role} aria-current={step===i+1 ? "step":undefined}>
            <span>{step>i+1 ? <Check size={15}/> : i+1}</span>{role}
          </li>)}
      </ol>
      {merchant ? <DraftEditor vault={vault} drafts={drafts} change={change} samples={samples}
        register={()=>go("registered")}/> : stage==="registered" ? <div className="columns">
        <section className="panel demoList">
          <h2>Registered invoices <span>{invoices.length}</span></h2>
          <p>Expand a W-address route to see the full address.</p>
          <InvoiceBoard rows={invoices.map(row=>({...row,status:"Open"}))}/>
          <div className="reviewTotal">Invoice total <strong>{sum(invoices)} USDC</strong></div>
        </section>
        <aside className="panel demoList">
          <h2>Customer access</h2>
          <p>The merchant registered these routes into one simulated Soroban vault.</p>
          <code>{vault}</code>
          <p className="done" role="status">✓ {invoices.length} {invoices.length===1?"invoice":"invoices"} registered</p>
          <button className="primary" onClick={()=>go("customer")}>
            Unlock demo statement <ArrowRight size={17}/>
          </button>
        </aside>
      </div> : <>
      {!customer && <div className="panel results">
        <div><h2>{treasury ? "Treasury · Merchant collections" : "Merchant · Payment verified"}</h2>
          <p>{treasury ? "All collected USDC is held in the demo vault. Nothing has been withdrawn." :
            "One simulated pay_batch matched each tagged transfer to an invoice."}</p>
        </div>
        <button className="primary" onClick={()=>go(treasury ? "dashboard" : "treasury")}>
          {treasury ? "Back to Merchant" : "View Treasury"} <ArrowRight size={17}/>
        </button>
      </div>}
      <div className="columns">
        <section className="panel">
          <div className="panelTitle">
            <h2>{treasury ? "Held allocations" : "Invoices"} <span>{paid.size}/{invoices.length} paid</span></h2>
            {customer && !!open.length && <button className="link" onClick={()=>setSelected(all ? [] : open.map(row=>row.w))}>
              {all ? "Deselect all" : "Select all"}</button>}
          </div>
          <div className="head row"><span>Merchant invoice</span><span>W route</span><span>Amount (USDC)</span></div>
          {(treasury ? collected : invoices).map((row,i)=>{
            const Icon=icons[i];
            const done=paid.has(row.w);
            const checked=selected.includes(row.w);
            return <div className="demoRow" key={row.w}>
              <div className="row">
                <label className="titleCell">
                  {done ? <CheckCircle2 className="done" size={20}/> : !customer ? null : <>
                    <input type="checkbox" checked={checked} onChange={()=>setSelected(prev=>
                      checked ? prev.filter(w=>w!==row.w) : [...prev,row.w])}/>
                    <span className="box">{checked && <Check size={14}/>}</span>
                  </>}
                  <span className={`icon shade${i}`}><Icon size={21}/></span>
                  <span>{row.label}<small>{row.ref}{done && <b className="done"> · Paid</b>}</small>
                    {customer && !done && <small>Due {dueDate(row.due)}</small>}</span>
                </label>
                <details>
                  <summary aria-label={row.label+" W route"}>W…{row.w.slice(-7)} <ChevronDown size={15}/></summary>
                  <div>Demo route {row.route}<code>{row.w}</code></div>
                </details>
                <strong>{formatAmount(BigInt(row.units))}</strong>
              </div>
            </div>;
          })}
          <div className="balance">{treasury ? "Held in vault" : "Outstanding"} <strong>{sum(treasury ? collected : open)} USDC</strong></div>
        </section>
        <aside>
          <section className="panel">
            <div className="card"><Waves/>
              <div className="cardTitle">{customer ? "Selected total" : "Collected"} <Layers size={21}/></div>
              <div className="amount" aria-live="polite">{sum(customer ? chosen : collected)} <span><Usdc/>USDC</span></div>
              <div className="caption">{customer ? chosen.length+" invoices selected" : paid.size+" invoices paid"}</div>
            </div>
            <div className="summary">
              <h2>{customer ? "Customer checkout" : "Vault summary"}</h2>
              {customer ? <>
                <p>Selected invoices <b>{chosen.length}</b></p>
                <p>Simulated approvals <b>{chosen.length ? 1 : 0}</b></p>
                <div className="action">
                  <div className="mobileTotal">Selected total<strong>{sum(chosen)} USDC</strong></div>
                  <button className="primary" disabled={!chosen.length} onClick={()=>show("review")}>
                    Review selection <ArrowRight size={17}/></button>
                </div>
              </> : <>
                <p>Collected <b>{sum(collected)} USDC</b></p>
                <p>Held allocations <b>{paid.size}</b></p>
                <p>Receipts <b>{receipts.length}</b></p>
                <button className="primary" onClick={open.length ? ()=>go("customer") : reset}>
                  {open.length ? "Pay remaining invoices" : "Try again"}
                </button>
              </>}
            </div>
          </section>
          {receipts.map(receipt=><section key={receipt.id} className="panel demoReceipt">
            <h2>Demo receipt</h2><Breakdown receipt={receipt}/>
          </section>)}
        </aside>
      </div></>}
    </main>
    <dialog ref={dialog} className="demoDialog" aria-labelledby="demoTitle" onClose={()=>{if(view==="receipt") window.scrollTo(0,0);}} onCancel={e=>{if(busy)e.preventDefault();}}>
      <div className="dialogTitle">
        <h2 id="demoTitle">{view==="help" ? "About the demo" : view==="review" ? "Review selection" :
          view==="wallet" ? "Simulated Varial" : busy ? "PayTag · pay_batch" : "Demo payment complete"}</h2>
        {!busy && <button aria-label="Close" onClick={()=>dialog.current?.close()}><X size={20}/></button>}
      </div>
      <p><b>{mode}</b></p>
      {view==="help" && <p>Select invoices and expand their W routes. Review the total and approve once in simulated Varial. Never send funds to these sample addresses.</p>}
      {view==="review" && <>
        <p>One pay_batch transaction · One simulated Varial approval. Expand a row to check the full W address.</p>
        {chosen.map(row=><Route key={row.w} invoice={row} copyable={false}/>)}
        <div className="reviewTotal">Selected total <strong>{sum(chosen)} USDC</strong></div>
        <button className="primary" onClick={()=>show("wallet")}>Pay Demo</button>
      </>}
      {view==="wallet" && <>
        <h2>Customer · pay_batch</h2>
        <p>One approval covers all {chosen.length} selected invoices. This simulation will not contact a wallet or submit a transaction.</p>
        <div className="reviewTotal">Batch total <strong>{sum(chosen)} USDC</strong></div>
        <button className="primary" onClick={pay}>Approve once</button>
        <button className="link" onClick={()=>show("review")}>Back to review</button>
      </>}
      {busy && pending && <div role="status">
        {progress.slice(0,view==="approved"?1:view==="transfers"?2:3).map(step=>
          <p className="done" key={step}>✓ {step}</p>)}
        {pending.lines.map(row=><p key={row.w}>{row.label} · W…{row.w.slice(-7)} · {formatAmount(BigInt(row.units))} USDC</p>)}
      </div>}
      {view==="receipt" && latest && <>
        <p>{latest.lines.length} tagged transfers matched to {latest.lines.length} allocations. Expand a paid invoice for its receipt.</p>
        <Breakdown receipt={latest}/>
        <button className="primary" onClick={()=>dialog.current?.close()}>View Merchant dashboard</button>
      </>}
    </dialog>
  </>;
}
