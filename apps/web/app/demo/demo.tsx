"use client";

import {useEffect, useRef, useState} from "react";
import {ArrowRight, Check, CheckCircle2, ChevronDown, CircleHelp, Landmark, Layers, RotateCcw, X} from "lucide-react";
import {formatAmount, totalPayment} from "../../../../packages/domain/src/money";
import {Brand} from "../brand";
import {icons, type Invoice, Route, Usdc, Waves} from "../invoice-ui";
import "./demo.css";

type Receipt = {id: string; lines: Invoice[]};
type View = "help" | "review" | "approved" | "transfers" | "allocated" | "receipt";
const mode = "Demo mode — simulated wallet.";
const progress = ["One approval received", "Tagged transfers matched", "Allocations recorded"];
const next = {approved:"transfers", transfers:"allocated", allocated:"receipt"} as const;
const sum = (rows: Invoice[]) =>
  formatAmount(rows.length ? totalPayment(rows.map(row=>BigInt(row.units))) : 0n);

function Breakdown({receipt}: {receipt: Receipt}) {
  return <div className="breakdown">
    <p>{receipt.id} · One simulated approval · {sum(receipt.lines)} USDC</p>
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
export default function Demo({invoices}: {invoices: Invoice[]}) {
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
    if (!busy) return;
    const timer = window.setTimeout(()=>setView(next[view]),750);
    return ()=>window.clearTimeout(timer);
  },[busy,view]);

  function show(screen: View) {
    setView(screen);
    dialog.current?.showModal();
    dialog.current?.scrollTo(0,0);
  }
  function pay() {
    if (view!=="review" || !chosen.length) return;
    const receipt = {id:"DEMO-"+(receipts.length+1),lines:chosen};
    setReceipts(previous=>previous.some(r=>r.id===receipt.id) ? previous : [receipt,...previous]);
    setSelected([]);
    setView("approved");
    dialog.current?.scrollTo(0,0);
  }
  function reset() {
    setReceipts([]);
    setSelected([]);
    setView("review");
  }
  const latest=receipts[0];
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
        <h1>Invoice dashboard</h1>
        <p><b>{mode}</b> No funds move. Refresh to start over.</p>
      </div></div>
      <div className="columns">
        <section className="panel">
          <div className="panelTitle">
            <h2>Invoices <span>{paid.size}/{invoices.length} paid</span></h2>
            {!!open.length && <button className="link" onClick={()=>setSelected(all ? [] : open.map(row=>row.w))}>
              {all ? "Deselect all" : "Select all"}</button>}
          </div>
          <div className="head row"><span>Merchant invoice</span><span>W route</span><span>Amount (USDC)</span></div>
          {invoices.map((row,i)=>{
            const Icon=icons[i];
            const done=paid.has(row.w);
            const checked=selected.includes(row.w);
            return <div className="demoRow" key={row.w}>
              <div className="row">
                <label className="titleCell">
                  {done ? <CheckCircle2 className="done" size={20}/> : <>
                    <input type="checkbox" checked={checked} onChange={()=>setSelected(prev=>
                      checked ? prev.filter(w=>w!==row.w) : [...prev,row.w])}/>
                    <span className="box">{checked && <Check size={14}/>}</span>
                  </>}
                  <span className={`icon shade${i}`}><Icon size={21}/></span>
                  <span>{row.label}<small>{row.ref}{done && <b className="done"> · Paid</b>}</small></span>
                </label>
                <details>
                  <summary aria-label={row.label+" W route"}>W…{row.w.slice(-7)} <ChevronDown size={15}/></summary>
                  <div>Demo route {row.route}<code>{row.w}</code></div>
                </details>
                <strong>{formatAmount(BigInt(row.units))}</strong>
              </div>
            </div>;
          })}
          <div className="balance">Outstanding <strong>{sum(open)} USDC</strong></div>
        </section>
        <aside>
          <section className="panel">
            <div className="card"><Waves/>
              <div className="cardTitle">{open.length ? "Selected total" : "Total paid"} <Layers size={21}/></div>
              <div className="amount" aria-live="polite">{sum(open.length ? chosen : invoices)} <span><Usdc/>USDC</span></div>
              <div className="caption">{open.length ? chosen.length+" invoices selected" : "All invoices paid"}</div>
            </div>
            <div className="summary">
              <h2>{open.length ? "Customer checkout" : "Demo complete"}</h2>
              {open.length ? <>
                <p>Selected invoices <b>{chosen.length}</b></p>
                <p>Simulated approvals <b>{chosen.length ? 1 : 0}</b></p>
                <div className="action">
                  <div className="mobileTotal">Selected total<strong>{sum(chosen)} USDC</strong></div>
                  <button className="primary" disabled={!chosen.length} onClick={()=>show("review")}>
                    Review selection <ArrowRight size={17}/></button>
                </div>
              </> : <button className="primary" onClick={reset}>Try again <RotateCcw size={16}/></button>}
            </div>
          </section>
          {receipts.map(receipt=><section key={receipt.id} className="panel demoReceipt">
            <h2>Demo receipt</h2><Breakdown receipt={receipt}/>
          </section>)}
        </aside>
      </div>
    </main>
    <dialog ref={dialog} className="demoDialog" aria-labelledby="demoTitle" onCancel={e=>{if(busy)e.preventDefault();}}>
      <div className="dialogTitle">
        <h2 id="demoTitle">{view==="help" ? "About the demo" : view==="review" ? "Review selection" :
          busy ? "Simulating checkout" : "Demo payment complete"}</h2>
        {!busy && <button aria-label="Close" onClick={()=>dialog.current?.close()}><X size={20}/></button>}
      </div>
      <p><b>{mode}</b></p>
      {view==="help" && <p>Select invoices and expand their W routes. Pay Demo simulates one approval for the entire batch. Never send funds to these sample addresses.</p>}
      {view==="review" && <>
        <p>Expand an invoice to check its W route. Pay Demo simulates one approval for the whole batch.</p>
        {chosen.map(row=><Route key={row.w} invoice={row} copyable={false}/>)}
        <div className="reviewTotal">Selected total <strong>{sum(chosen)} USDC</strong></div>
        <button className="primary" onClick={pay}>Pay Demo</button>
      </>}
      {busy && latest && <div role="status">
        {progress.slice(0,view==="approved"?1:view==="transfers"?2:3).map(step=>
          <p className="done" key={step}>✓ {step}</p>)}
        {latest.lines.map(row=><p key={row.w}>{row.label} · W…{row.w.slice(-7)} · {formatAmount(BigInt(row.units))} USDC</p>)}
      </div>}
      {view==="receipt" && latest && <>
        <p>{latest.lines.length} tagged transfers matched to {latest.lines.length} allocations. Expand a paid invoice for its receipt.</p>
        <Breakdown receipt={latest}/>
        <button className="primary" onClick={()=>dialog.current?.close()}>View dashboard</button>
      </>}
    </dialog>
  </>;
}
