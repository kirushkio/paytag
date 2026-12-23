"use client";

import { useEffect, useState } from "react";
import { VaultSetup } from "./vault-setup";
import { RefreshCw } from "lucide-react";
import { TESTNET } from "../../../packages/stellar/src/network";
import { createTrustline, showToken, status } from "./trustline";

export type Wallets = Record<"Customer" | "Merchant" | "Treasury", string>;
type State = Awaited<ReturnType<typeof status>>;

function errorMessage(error: unknown) {
  if (error instanceof Error && !(error instanceof TypeError)) return error.message;
  return "Could not reach Testnet or Varial. Refresh to check your account before retrying.";
}

export default function TrustlinePanel({ wallets, release, role, setRole, busy, setBusy }: {
  wallets: Wallets; release: string; role: keyof Wallets;
  setRole: (role:keyof Wallets)=>void; busy:boolean; setBusy:(value:boolean)=>void;
}) {
  const [state, setState] = useState<State>();
  const [message, setMessage] = useState("");
  const [refresh, setRefresh] = useState(0);
  const address = wallets[role];

  useEffect(() => {
    let current = true;
    setState(undefined);
    setMessage("Checking Horizon…");
    status(address).then(result => {
      if (!current) return;
      setState(result);
      setMessage(result.failed ? "Previous request failed or expired. Check Varial and try again." : "");
    }).catch(error => {
      if (current) setMessage(errorMessage(error));
    });
    return () => { current = false; };
  }, [address, refresh]);

  async function submit() {
    if (busy || !state || state.pending) return;
    setBusy(true);
    setMessage("Checking the selected account…");
    try {
      if (state.trust) {
        await showToken(address);
        setMessage("USDC added to the Varial token list.");
      } else {
        await createTrustline(address, setMessage);
        setState(await status(address));
        setMessage("");
      }
    } catch (error) {
      setMessage(errorMessage(error));
      try {
        setState(await status(address));
      } catch {
        setState(undefined);
      }
    } finally {
      setBusy(false);
    }
  }

  const ready = state?.trust?.is_authorized;
  return <section className="panel trustline" aria-label="USDC trustline">
    <div className="trustHeader">
      <h2>Testnet wallet role</h2>
      <button className="link" disabled={busy} onClick={() => setRefresh(n => n + 1)}>
        <RefreshCw size={15}/>Refresh
      </button>
    </div>
    <div className="trustControls">
      <select aria-label="Varial account" value={role} disabled={busy}
        onChange={e => {
          if (e.target.value === role) return;
          setState(undefined);
          setRole(e.target.value as keyof Wallets);
        }}>
        {Object.keys(wallets).map(name => <option key={name}>{name}</option>)}
      </select>
      <div className="trustAccount">
        <code>{address || "Account missing from Testnet configuration"}</code>
        {state && <p>{state.pending ? "Awaiting confirmation. Refresh to recheck." :
          ready ? "Trustline active · " + state.trust?.balance + " USDC" :
          state.trust ? "Trustline exists. Issuer authorization required." :
          "Change Trust · Max fee 0.00001 XLM · 0.5 XLM reserve"}</p>}
      </div>
      <button className={ready ? "link" : "primary"} onClick={submit}
        disabled={busy || !state || !!state.pending || (!!state.trust && !ready)}>
        {state?.trust ? "Show USDC in Varial" : "Create USDC Trustline"}
      </button>
    </div>
    <div role="status">{message}</div>
    {state?.pending && <code>{state.pending}</code>}
    {role !== "Customer" && ready && <details key={role} className="presets"><summary>Recording 02 and 03 · Preset invoices and vault</summary>
      <VaultSetup merchant={role === "Merchant"}
      wallets={wallets} release={release} busy={busy} setBusy={setBusy} /></details>}
    <details>
      <summary>Circle USDC issuer and contract</summary>
      <p>Testnet issuer</p><code>{TESTNET.issuer}</code>
      <p>Stellar Asset Contract</p><code>{TESTNET.token}</code>
    </details>
  </section>;
}
