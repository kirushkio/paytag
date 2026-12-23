"use client";
import {Brand} from "./brand";

import { Access, Receipts, usePrivateStatement } from "./private-statement";
import {Merchant} from "./merchant";
import { batchGroup,liveLimit } from "../../../packages/stellar/src/checkout";
import TrustlinePanel, { type Wallets } from "./trustline-panel";
import { useRef, useState } from "react";
import {
  ArrowRight, Check, CircleHelp,
  Landmark, Layers, Printer, ShieldCheck, X,
} from "lucide-react";
import { formatAmount, totalPayment } from "../../../packages/domain/src/money";

import {icons, dueDate, InvoiceBoard, Route, Waves, Usdc} from "./invoice-ui";

export default function Statement({wallets, release}: {wallets: Wallets; release: string}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [view, setView] = useState<"review" | "help">("review");
  const dialog = useRef<HTMLDialogElement>(null);
  const [role, setRole] = useState<keyof Wallets>("Customer");
  const [registering,setRegistering]=useState(false);
  const session = usePrivateStatement(wallets[role], () => {
    setSelected([]);
    dialog.current?.close();
  },role);
  const live = session.data;
  const invoices = live?.fees.filter(f => !f.hash && Date.parse(f.due)>Date.now()) ?? [];
  const expired = live?.fees.some(f=>!f.hash && Date.parse(f.due)<=Date.now());
  const chosen = invoices.filter(item => selected.includes(item.ref));
  const count = chosen.length;
  const activeGroup=chosen[0] ?? invoices[0];
  const compatible=invoices.filter(item=>activeGroup && batchGroup(item)===batchGroup(activeGroup));
  const all = count === Math.min(liveLimit,compatible.length);
  const total = formatAmount(count ? totalPayment(chosen.map(item => BigInt(item.units))) : 0n);
  const due = formatAmount(invoices.reduce((n,row)=>n+BigInt(row.units),0n));


  function open(next: typeof view) {
    setView(next);
    dialog.current?.showModal();
    dialog.current?.scrollTo(0,0);
  }
  function toggle(ref: string) {
    setSelected(prev => prev.includes(ref) ? prev.filter(id => id !== ref) : [...prev, ref]);
  }

  return <>
    <header><div className="wrap bar">
      <a className="homeLink" href="/"><Brand/></a>
      <div className="tools">
        <span className="network"><i/>Stellar Testnet</span>
        <button className="help" aria-label="Help" onClick={() => open("help")}><CircleHelp size={19}/> <span>Help</span></button>
      </div>
    </div></header>
    <main className="wrap liveApp">
      <div className="intro">
        <div>
          <div className="college"><Landmark size={18}/>Northbridge College</div>
          <h1>{role === "Merchant" ? "Merchant invoices" : role === "Treasury" ? "Treasury overview" : "Fee statement"}</h1>
          <p>{live && role!=="Customer" ? "Verified invoices and payments · Read only" : live ? (invoices.length ? "Select up to five open invoices for one Testnet payment." : (expired ? "No payable invoices · Due date passed" : "No open invoices · 0.00 USDC outstanding")) :
            role === "Customer" ? "Choose Merchant to register invoices or unlock your Customer statement below." :
            role === "Merchant" ? "Review the routes before you register. Switch to Customer after registration." :
            "Read-only vault totals and invoice status from Stellar Testnet."}</p>
        </div>
        {live && <button className="print" onClick={() => window.print()}><Printer size={17}/>Print statement</button>}
      </div>
      {!live && Object.values(wallets).some(Boolean) && <TrustlinePanel wallets={wallets} release={release}
        role={role} setRole={setRole} busy={session.busy || registering} setBusy={setRegistering}/>}
      {wallets[role] && release && !registering && <Access session={session}/>}
      {!live && role==="Merchant" && release && <Merchant wallets={wallets} release={release}
        busy={registering || session.busy} setBusy={setRegistering}/>}
      {live && role!=="Customer" && <section className="panel editor">
        <h2>Invoice board <span>{invoices.length} open</span></h2>
        <InvoiceBoard rows={live.fees.map(f=>({...f,status:f.hash?"Paid": Date.parse(f.due)<=Date.now()?"Expired":"Open"}))}/>
      </section>}
      {live && role==="Customer" && !invoices.length && !live.suspended &&
        <section className="panel editor">No open invoices yet. Merchant must register invoices first.</section>}
      {live && role==="Customer" && compatible.length<invoices.length &&
        <p>Pay one registration group at a time. Clear the selection to switch groups.</p>}
      {live && role==="Customer" && invoices.length > 0 && <div className="columns">
        <section className="panel">
          <div className="panelTitle">
            <h2>Open invoices <span>{invoices.length}</span></h2>
            <button className="link" disabled={!invoices.length || session.blocked}
              onClick={() => setSelected(all ? [] : compatible.slice(0,liveLimit).map(item => item.ref))}>
              {all ? "Deselect all" : compatible.length<invoices.length ? "Select group" : compatible.length > liveLimit ? "Select first five" : "Select all"}
            </button>
          </div>
          <div className="head row" aria-hidden="true">
            <span>Invoice</span><span>Due date</span><span>Amount (USDC)</span>
          </div>
          {invoices.map((item, i) => {
            const Icon = icons[i % icons.length];
            const checked = selected.includes(item.ref);
            const deadline = dueDate(item.due);
            return <label key={item.ref} className="row fee">
              <span className="titleCell">
                <input type="checkbox" checked={checked} disabled={(session.blocked || (!checked && (count >= liveLimit || (count>0 && !compatible.includes(item)))))} onChange={() => toggle(item.ref)} />
                <span className="box">{checked && <Check size={14} strokeWidth={3}/>}</span>
                <span className={`icon shade${i % icons.length}`}><Icon size={21} strokeWidth={1.8}/></span>
                <span>{item.label}<small>{item.ref}</small><time className="mobileDate">Due {deadline}</time></span>
              </span>
              <time className="date" dateTime={item.due}>{deadline}</time>
              <strong>{formatAmount(BigInt(item.units))}</strong>
            </label>;
          })}
          <div className="balance">Total outstanding <strong>{due} USDC</strong></div>
        </section>
        <aside>
          <section className="panel payment">
            <div className="card">
              <Waves/>
              <div className="cardTitle">Selected total <Layers size={21}/></div>
              <div className="amount" aria-live="polite">{total} <span><Usdc/>USDC</span></div>
              <div className="caption">{count} of {invoices.length} invoices selected</div>
            </div>
            <div className="summary">
              <h2>Payment summary</h2>
              <p>Selected invoices <b>{count}</b></p>
              <p>Network fee (XLM) <b>0.10 maximum</b></p>
              <div className="action">
                <div className="mobileTotal">Selected total<strong>{total} USDC</strong></div>
                <button className="primary" disabled={!count || session.blocked} onClick={() => open("review")}>
                  Review selection <ArrowRight size={18}/>
                </button>
              </div>
            </div>
          </section>
          <div className="note"><ShieldCheck size={19}/><div><b>Stellar Testnet</b>
            <p>Review one batch in Varial. A receipt appears after all transfers and allocations are verified.</p>
          </div></div>
        </aside>
      </div>}
      {live && <Receipts fees={live.fees}/>}
    </main>
    <dialog ref={dialog} aria-labelledby="dialog-title">
      <div className="dialogTitle">
        <h2 id="dialog-title">{view === "help" ? "About this statement" : "Review selection"}</h2>
        <button aria-label="Close" onClick={() => dialog.current?.close()}><X size={20}/></button>
      </div>
      {view === "help" ? <div className="helpText">
        <h3>How do I choose fees?</h3>
        <p>Toggle any invoice to include it in your total. You can pay up to five open private invoices at once.</p>
        <h3>How are equal fees kept separate?</h3>
        <p>Each invoice has its own route to the college vault. Select two fees, then expand each row in the review to compare their addresses.</p>
        <h3>Can I send funds?</h3>
        <p>Unlock the private statement for Testnet payments. Varial will show the network fee in XLM.</p>
      </div> : live && role==="Customer" && <>
        <p>One pay_batch transaction · One Varial payment approval. Expand a row to check its W address. Maximum fee 0.10 test XLM.</p>
        {chosen.map(item => <Route key={item.ref} invoice={item}/>)}
        <div className="reviewTotal">Selected total <strong>{total} USDC</strong></div>
          <p role="status">{session.notice}</p>
          <button className="primary" disabled={session.blocked || !count} onClick={() => session.run("pay",chosen)}>
            {session.busy ? "Checking payment…" : "Pay " + total + " USDC with Varial"}
          </button>
      </>}
    </dialog>
  </>;
}
