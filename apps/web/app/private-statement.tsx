"use client";

import { useEffect, useRef, useState } from "react";
import { Transaction } from "@stellar/stellar-sdk";
import { LockKeyhole, RefreshCw } from "lucide-react";
import { TESTNET } from "../../../packages/stellar/src/network";
import { prepareCheckout, type Fee, type StatementData } from "../../../packages/stellar/src/checkout";
import { formatAmount } from "../../../packages/domain/src/money";
import { checkWallet, verifySigned } from "./trustline";

async function request(action: string, args: Record<string,string> = {}) {
  const response = await fetch("/api/statement", {method: "POST", cache: "no-store",
    headers: {"Content-Type":"application/json"}, body: JSON.stringify({action,...args})});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Statement unavailable.");
  return result;
}

export function usePrivateStatement(address: string, reset: () => void,role:"Merchant"|"Treasury"|"Customer") {
  const api=(action:string,args:Record<string,string>={})=>request(action,{...args,role});
  const [data, setData] = useState<StatementData>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [locked, setLocked] = useState(false);
  useEffect(()=>{setNotice("");},[role]);
  const working = useRef(false);
  const generation = useRef(0);
  const networkPassphrase = TESTNET.passphrase;
  function clear() {
    generation.current++;
    setData(undefined);
    setNotice("");
    setLocked(false);
    reset();
  }
  useEffect(() => {
    if (!data) return;
    const timer = setTimeout(clear, 15 * 60 * 1000);
    return () => clearTimeout(timer);
  }, [!!data]);

  async function run(action: "unlock"|"lock"|"refresh"|"recover"|"pay", rows: Fee[] = [], hash = "") {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setNotice("");
    const active = generation.current;
    let submitted = false;
    if (action === "refresh") hash = data?.pending ?? "";
    try {
      if (action === "lock") {
        clear();
        await api("lock");
        return;
      }
      if (action === "unlock") {
        setNotice("Connect the "+role+" wallet and sign a view-only message.");
        const wallet = await checkWallet(address, true);
        const {message} = await api("challenge");
        if (!/Challenge [a-f0-9]{64}$/.test(message) || !message.startsWith("PayTag Batch · View private Testnet invoices and receipts\n" + location.origin +
          "\n"+role+" " + address + "\nNo payment authorized.\nChallenge ")) throw new Error("Unexpected login request.");
        const signed = await wallet.signMessage(message, {address, networkPassphrase});
        if (signed.error || !signed.signedMessage || signed.signerAddress !== address) throw new Error("Wallet sign-in cancelled.");
        const signature = typeof signed.signedMessage === "string" ? signed.signedMessage :
          btoa(String.fromCharCode(...signed.signedMessage));
        await api("unlock",{signature});
      }
      if (action === "pay") {
        if (role!=="Customer" || !data || locked || data.suspended || data.pending) throw new Error("Refresh to check the previous payment.");
        setNotice("Simulating the selected invoices…");
        const wallet = await checkWallet(address, true);
        const {tx, server} = await prepareCheckout(address,rows);
        await checkWallet(address,false);
        if (generation.current !== active) return;
        setNotice("Review one pay_batch in Varial · Fee up to " + (Number(tx.fee)/1e7).toFixed(7) + " test XLM");
        const signed = await wallet.signTransaction(tx.toXdr(), {address, networkPassphrase});
        if (signed.error || !signed.signedTxXdr) throw new Error("Payment signature declined.");
        if (signed.signerAddress && signed.signerAddress !== address) throw new Error("Unexpected signer.");
        hash = verifySigned(tx,signed.signedTxXdr);
        await checkWallet(address,false);
        if (generation.current !== active) return;
        setLocked(true);
        const reservation = await api("reserve",{unsigned:tx.toXdr()});
        if (reservation.hash !== hash) throw new Error("Reservation mismatch.");
        setData({...data,pending:hash});
        submitted = true;
        const result = await server.sendTransaction(new Transaction(signed.signedTxXdr, networkPassphrase));
        if (result.hash !== hash) throw new Error("Submission mismatch.");
      }
      setNotice("Reconciling with Stellar Testnet…");
      for (let i=0; i<8; i++) {
        const result: StatementData = await api("read",action === "recover" ? {hash} : {});
        if (active !== generation.current) return;
        setData(result);
        setLocked(false);
        reset();
        setNotice(result.message || (hash && result.fees.some(row => row.hash === hash) ? "Payment verified. Receipt available below." : ""));
        if (!result.pending || !submitted) break;
        await new Promise(resolve => setTimeout(resolve, 2500));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Statement unavailable.";
      if (message.startsWith("Unlock the private")) clear();
      setNotice(submitted ? "Submission uncertain. Refresh to check the saved hash before trying again." : message.slice(0,190));
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  return {data,role,busy,notice,run,blocked: busy || locked || !!data?.suspended || !!data?.pending};
}

export function Access({session}: {session: ReturnType<typeof usePrivateStatement>}) {
  const {data, role, run, busy, notice} = session;
  return <section className="panel access">
    <div className="trustControls">
      <div className="trustAccount">
        <h2><LockKeyhole size={18}/>{role==="Customer" ? (data ? "Private statement" : "Customer access") : role+" · Private invoice board"}</h2>
        <p>{data ? (data.local ? "Local PostgreSQL · Stellar Testnet" : "Supabase · Stellar Testnet") :
          "Sign a message in Varial to view your invoices and receipts. No payment is made."}</p>
      </div>
      {data && <button className="link" disabled={busy} onClick={()=>run("refresh")}><RefreshCw size={15}/>Refresh</button>}
      <button className="link" disabled={busy} onClick={()=>run(data ? "lock" : "unlock")}>
        {data ? "Lock statement" : role==="Customer" ? "Unlock with Varial" : "Unlock board with Varial"}</button>
    </div>
    <div role="status">{notice}</div>
    {data?.pending && <><p>Pending payment</p><code>{data.pending}</code></>}
    {data && role==="Customer" && <details><summary>Recover a payment by transaction hash</summary>
      <form onSubmit={e => {
        e.preventDefault();
        const hash = String(new FormData(e.currentTarget).get("hash")).trim().toLowerCase();
        run("recover",[],hash);
      }}>
        <input name="hash" aria-label="Payment transaction hash" placeholder="64-character Testnet transaction hash"
          pattern="[0-9a-fA-F]{64}" required/>
        <button className="link" disabled={busy}>Verify receipt</button>
      </form>
    </details>}
  </section>;
}

export function Receipts({fees}: {fees: Fee[]}) {
  const paid = fees.filter(f => f.hash);
  if (!paid.length) return null;
  const hashes = Array.from(new Set([...paid].sort((a,b)=>(b.ledger ?? 0)-(a.ledger ?? 0)).map(f=>f.hash!)));
  const gross = paid.reduce((sum,f)=>sum+BigInt(f.units),0n);
  const held = paid.reduce((sum,f)=>sum-BigInt(f.refunded ?? 0)-BigInt(f.withdrawn ?? 0),gross);
  return <section className="panel receipts">
    <div className="panelTitle"><h2>Paid invoices <span>{paid.length}</span></h2>
      <button className="link" onClick={()=>window.print()}>Print receipts</button></div>
    <div className="vaultFigures">
      <div>Batch receipts<strong>{hashes.length}</strong></div>
      <div>Collected<strong>{formatAmount(gross)} USDC</strong></div>
      <div>Held allocations<strong>{formatAmount(held)} USDC</strong></div>
    </div>
    {hashes.map(hash => {
      const group = paid.filter(f => f.hash === hash);
      const first = group[0];
      const total = formatAmount(group.reduce((sum,f) => sum+BigInt(f.units),0n));
      return <details key={hash} open>
        <summary><span>{group.map(f=>f.label).join(" + ")}<small>Verified · Ledger {first.ledger}</small></span>
          <strong>{total} USDC</strong></summary>
        <p>{new Date(first.paid!).toUTCString()} · Batch {first.batch}</p>
        <p>Transaction hash</p><a href={"https://horizon-testnet.stellar.org/transactions/"+hash} target="_blank" rel="noreferrer"><code>{hash}</code></a>
        {group.map(f => <div key={f.ref} className="receiptLine">
          <span className="invoiceState" data-state="Paid">Paid</span> <b>{f.ref} · {f.label} · {formatAmount(BigInt(f.units))} USDC</b>
          <p>Refunded {formatAmount(BigInt(f.refunded ?? 0))} · Withdrawn {formatAmount(BigInt(f.withdrawn ?? 0))} · Held {formatAmount(BigInt(f.units)-BigInt(f.refunded ?? 0)-BigInt(f.withdrawn ?? 0))} USDC</p>
          <code>Route {f.route}</code><code>{f.w}</code><code>Transfer {f.transfer}</code><code>Allocation {f.allocation}</code>
        </div>)}
      </details>;
    })}
  </section>;
}
