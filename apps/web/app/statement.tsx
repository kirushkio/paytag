"use client";

import TrustlinePanel, { type Wallets } from "./trustline-panel";
import { useRef, useState } from "react";
import {
  ArrowRight, BookOpen, BusFront, Check, ChevronDown, CircleHelp, Copy,
  FilePenLine, FlaskConical, GraduationCap, Landmark, Layers, Printer, ShieldCheck, X,
} from "lucide-react";
import { formatAmount, totalPayment } from "../../../packages/domain/src/money";

type Invoice = { ref: string; label: string; units: string; due: string; route: string; w: string };
const icons = [GraduationCap, FilePenLine, BookOpen, FlaskConical, BusFront];

function Brand() {
  return <div className="brand">
    <svg width="37" height="37" viewBox="0 0 40 40" aria-hidden="true">
      <path fill="#889bff" d="M4 18 19 3h13a4 4 0 0 1 4 4v13L20 36a4 4 0 0 1-5.6 0L4 25.6a5.4 5.4 0 0 1 0-7.6Z"/>
      <path fill="#3e60f6" d="M4 18 19 3h7L10 19a4 4 0 0 0 0 5.6l10.6 10.8-.6.6a4 4 0 0 1-5.6 0L4 25.6a5.4 5.4 0 0 1 0-7.6Z"/>
      <circle cx="27" cy="12" r="3.6" fill="#080f21"/>
    </svg>
    PayTag <span>Batch</span>
  </div>;
}

function Waves() {
  return <svg className="waves" viewBox="0 0 400 180" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="strand" x1="0" y1="0" x2="1" y2="0">
        <stop stopColor="#93baff" stopOpacity="0"/>
        <stop offset=".47" stopColor="#84d6ff"/>
        <stop offset="1" stopColor="#ded1ff"/>
      </linearGradient>
    </defs>
    {Array.from({length: 36}, (_, i) => (
      <path key={i} fill="none" stroke="url(#strand)" strokeWidth=".9" opacity=".62"
        d={`M -10 ${142 + i * 2} C 90 ${150 + i * 2.7}, 170 ${208 - i * 3}, 254 ${118 + i * 1.4} S 370 ${-40 + i * 5}, 450 ${65 - i * 2.8}`} />
    ))}
  </svg>;
}

function Usdc() {
  return <svg viewBox="0 0 32 32" width="25" height="25" aria-hidden="true">
    <circle cx="16" cy="16" r="15" fill="white"/>
    <path stroke="#3456d8" strokeWidth="1.9" strokeLinecap="round" fill="none"
      d="M12 6a10.8 10.8 0 0 0 0 20m8-20a10.8 10.8 0 0 1 0 20M16 8v2m4 3c-.8-4-8-3.5-8 .2 0 4 8 1.7 8 5.6 0 3.9-7.4 4.1-8 .1M16 22v2"/>
  </svg>;
}

function Route({ invoice }: { invoice: Invoice }) {
  const [status, setStatus] = useState("Copy address");
  async function copy() {
    try {
      await navigator.clipboard.writeText(invoice.w);
      setStatus("Copied");
    } catch {
      setStatus("Select the address to copy it manually");
    }
  }
  return <details>
    <summary>
      <span>{invoice.label}<small>{invoice.ref}</small></span>
      <strong>{formatAmount(BigInt(invoice.units))}</strong><ChevronDown size={17}/>
    </summary>
    <p>Route {invoice.route}</p><code>{invoice.w}</code>
    <button className="link" onClick={copy}><Copy size={15}/><span aria-live="polite">{status}</span></button>
  </details>;
}

export default function Statement({ invoices, wallets, release }: { invoices: Invoice[]; wallets: Wallets; release: string }) {
  const [selected, setSelected] = useState(() => invoices.map(item => item.ref));
  const [view, setView] = useState<"review" | "help">("review");
  const dialog = useRef<HTMLDialogElement>(null);
  const chosen = invoices.filter(item => selected.includes(item.ref));
  const count = chosen.length;
  const all = count === invoices.length;
  const total = formatAmount(count ? totalPayment(chosen.map(item => BigInt(item.units))) : 0n);
  const due = formatAmount(totalPayment(invoices.map(item => BigInt(item.units))));
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

  function open(next: typeof view) {
    setView(next);
    dialog.current?.showModal();
  }
  function toggle(ref: string) {
    setSelected(prev => prev.includes(ref) ? prev.filter(id => id !== ref) : [...prev, ref]);
  }

  return <>
    <header><div className="wrap bar">
      <Brand/>
      <div className="tools">
        <span className="network"><i/>Stellar Testnet</span>
        <button className="help" aria-label="Help" onClick={() => open("help")}><CircleHelp size={19}/> <span>Help</span></button>
      </div>
    </div></header>
    <main className="wrap">
      <div className="intro">
        <div>
          <div className="college"><Landmark size={18}/>Northbridge College</div>
          <h1>Fee statement</h1>
          <p>Choose the invoices you want to pay together.</p>
        </div>
        <button className="print" onClick={() => window.print()}><Printer size={17}/>Print statement</button>
      </div>
      {Object.values(wallets).some(Boolean) && <TrustlinePanel wallets={wallets} release={release} />}
      <div className="columns">
        <section className="panel">
          <div className="panelTitle">
            <h2>Open invoices <span>{invoices.length}</span></h2>
            <button className="link" onClick={() => setSelected(all ? [] : invoices.map(item => item.ref))}>
              {all ? "Deselect all" : "Select all"}
            </button>
          </div>
          <div className="head row" aria-hidden="true">
            <span>Invoice</span><span>Due date</span><span>Amount (USDC)</span>
          </div>
          {invoices.map((item, i) => {
            const Icon = icons[i];
            const checked = selected.includes(item.ref);
            const deadline = date.format(new Date(item.due));
            return <label key={item.ref} className="row fee">
              <span className="titleCell">
                <input type="checkbox" checked={checked} onChange={() => toggle(item.ref)} />
                <span className="box">{checked && <Check size={14} strokeWidth={3}/>}</span>
                <span className={`icon shade${i}`}><Icon size={21} strokeWidth={1.8}/></span>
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
              <p>Network fee (XLM) <b>Not quoted</b></p>
              <div className="action">
                <div className="mobileTotal">Selected total<strong>{total} USDC</strong></div>
                <button className="primary" disabled={!count} onClick={() => open("review")}>
                  Review selection <ArrowRight size={18}/>
                </button>
              </div>
            </div>
          </section>
          <div className="note"><ShieldCheck size={19}/><div><b>Testnet preview</b>
            <p>These sample invoices are for review only. Trustline setup is a separate Testnet action.</p>
          </div></div>
        </aside>
      </div>
    </main>
    <dialog ref={dialog} aria-labelledby="dialog-title">
      <div className="dialogTitle">
        <h2 id="dialog-title">{view === "help" ? "About this statement" : "Review selection"}</h2>
        <button aria-label="Close" onClick={() => dialog.current?.close()}><X size={20}/></button>
      </div>
      {view === "help" ? <div className="helpText">
        <h3>How do I choose fees?</h3>
        <p>Toggle any invoice to include it in your total. You can review up to five sample fees at once.</p>
        <h3>How are equal fees kept separate?</h3>
        <p>Each invoice has its own route to the college vault. Select Library and Laboratory, then expand each row in the review to compare their addresses.</p>
        <h3>Can I send funds?</h3>
        <p>This preview uses a local test vault. Never send funds to a sample address. A live checkout requires a separate network fee in XLM.</p>
      </div> : <>
        <p>Expand any invoice to inspect its sample payment route. All amounts are in USDC.</p>
        {chosen.map(item => <Route key={item.ref} invoice={item}/>)}
        <div className="reviewTotal">Selected total <strong>{total} USDC</strong></div>
        <p>Preview only. No transaction will be submitted.</p>
        <button className="primary" onClick={() => dialog.current?.close()}>Back to statement</button>
      </>}
    </dialog>
  </>;
}
