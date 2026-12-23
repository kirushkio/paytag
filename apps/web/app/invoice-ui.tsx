import {useState} from "react";
import {BookOpen, BusFront, ChevronDown, Copy, FilePenLine, FlaskConical, GraduationCap} from "lucide-react";
import {formatAmount} from "../../../packages/domain/src/money";

export type Invoice = { ref: string; label: string; units: string; due: string; route: string; w: string };
export const icons = [GraduationCap, FilePenLine, BookOpen, FlaskConical, BusFront];

export function Waves() {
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

export function Usdc() {
  return <svg viewBox="0 0 32 32" width="25" height="25" aria-hidden="true">
    <circle cx="16" cy="16" r="15" fill="white"/>
    <path stroke="#3456d8" strokeWidth="1.9" strokeLinecap="round" fill="none"
      d="M12 6a10.8 10.8 0 0 0 0 20m8-20a10.8 10.8 0 0 1 0 20M16 8v2m4 3c-.8-4-8-3.5-8 .2 0 4 8 1.7 8 5.6 0 3.9-7.4 4.1-8 .1M16 22v2"/>
  </svg>;
}

export function Route({ invoice, copyable = true }: { invoice: Invoice; copyable?: boolean }) {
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
      <span>{invoice.label}<small>{invoice.ref} · {shortRoute(invoice.w)}</small></span>
      <strong>{formatAmount(BigInt(invoice.units))}</strong><ChevronDown size={17}/>
    </summary>
    <p>Route {invoice.route}</p><code>{invoice.w}</code>
    {copyable && <button className="link" onClick={copy}><Copy size={15}/><span aria-live="polite">{status}</span></button>}
  </details>;
}

const dates = new Intl.DateTimeFormat("en-US", {dateStyle:"medium",timeZone:"UTC"});
export const dueDate = (iso:string) => dates.format(new Date(iso));
const shortRoute = (w:string) => w.slice(0,5)+"…"+w.slice(-9);

export function InvoiceBoard({rows}: {rows:(Invoice & {status:string})[]}) {
  return <div className="invoiceBoard" role="list" aria-label="Invoice board">
    <div className="boardLine boardHead" aria-hidden="true">
      <span>Invoice</span><span>Due date</span><span>W-address route</span><span>Status</span><span>USDC</span>
    </div>
    {rows.map(row=><div key={row.ref} role="listitem" className="boardLine">
      <span>{row.label}<small>{row.ref}</small></span>
      <time dateTime={row.due}>{dueDate(row.due)}</time>
      <details>
        <summary aria-label={row.label+" W route"}>{shortRoute(row.w)} <ChevronDown size={14}/></summary>
        <div>Route {row.route}<code>{row.w}</code></div>
      </details>
      <span className="invoiceState" data-state={row.status}>{row.status}</span>
      <strong>{formatAmount(BigInt(row.units))}</strong>
    </div>)}
  </div>;
}
