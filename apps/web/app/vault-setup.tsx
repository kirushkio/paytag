"use client";

import { useEffect, useState } from "react";
import { Transaction, rpc, scValToNative } from "@stellar/stellar-sdk";
import {
  deployment, read, networkPassphrase, prepareStep, RELEASE_SHA256, type Plan,
} from "../../../packages/stellar/src/deployment";
import { TESTNET } from "../../../packages/stellar/src/network";
import { checkWallet, verifySigned } from "./trustline";
import type { Wallets } from "./trustline-panel";

import { inspectInvoices, readInvoiceSet, prepareRegistration } from "../../../packages/stellar/src/registration";
import { encodeRoute } from "../../../packages/stellar/src/routes";
import { InvoiceBoard } from "./invoice-ui";
import { formatAmount } from "../../../packages/domain/src/money";

type Recording = 2 | 3;
type Step = "upload" | "deploy" | "register";
const server = new rpc.Server(TESTNET.rpc, {timeout: 20000});
const label = (step:Step, set:Recording) => ({
  upload: "Upload release WASM", deploy: "Deploy vault", register: "Register Recording 0"+set
})[step];
const key = (plan: Plan, step: Step, set: Recording) => "paytag:testnet:" + plan.vault.contractId() + ":" + (step === "register" ? "recording0"+set : step);

function receipt(plan: Plan, step: Step, set: Recording): {hash: string; until: number} | null {
  const stored = localStorage.getItem(key(plan, step, set));
  if (!stored) return null;
  const data = JSON.parse(stored);
  if (!/^[0-9a-f]{64}$/.test(data.hash) || !Number.isSafeInteger(data.until)) {
    throw new Error("Invalid transaction receipt.");
  }
  return data;
}

async function review(plan: Plan, merchant: boolean, set:Recording, wait = false) {
  let snapshot = await inspectInvoices(server, plan, set);
  const {stage} = snapshot;
  // Keep a signed attempt locked until the ledger proves success, failure or expiry.
  if (merchant && stage !== "verified") {
    const attempt = receipt(plan, stage, set);
    if (attempt) {
      for (let i = 0; ; i++) {
        const tx = await server.getTransaction(attempt.hash);
        if (tx.status === "FAILED" || (tx.status === "NOT_FOUND" && tx.latestLedgerCloseTime > attempt.until)) {
          localStorage.removeItem(key(plan, stage, set));
          throw new Error("Transaction failed or expired. Refresh to check before retrying.");
        }
        if (tx.status === "SUCCESS") {
          snapshot = await inspectInvoices(server, plan, set);
          if (snapshot.stage === stage) throw new Error("Awaiting ledger update. Refresh to check confirmation.");
          break;
        }
        if (!wait || i === 8) throw new Error("Confirmation pending. Refresh to recheck the original hash.");
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }
  }
  const rows = snapshot.rows.map(({name,id,units,status,deadline},i)=>({
    ref:"REC-"+set+"0"+(i+1), label:name, units:String(units), due:deadline, status,
    route:String(id), w:encodeRoute(plan.vault.contractId(),String(id))
  }));
  let held = 0n;
  if (rows.length) {
    const [managed, balance] = await Promise.all(["get_managed_held","get_vault_balance"].map(async method=>
      scValToNative(await read(server,plan,plan.vault.call(method)))));
    if (typeof managed !== "bigint" || typeof balance !== "bigint" || managed < 0n || balance < managed) {
      throw new Error("Could not verify vault holdings. Refresh to check the ledger.");
    }
    held = managed;
  }
  // When looking back at 02, include any later collections in the all-sets total.
  const later = set === 2 && snapshot.settled ? await readInvoiceSet(server,plan,3) : undefined;
  return {plan, ...snapshot, rows, held, collected:snapshot.collected+(later?.collected ?? 0n),
    later:later?.stage};
}

function message(error: unknown) {
  return error instanceof Error && !(error instanceof TypeError)
    ? error.message.slice(0, 220) : "Could not reach Varial or Testnet. Refresh to recheck.";
}

type Props = {
  merchant: boolean; wallets: Wallets; release: string; busy: boolean; setBusy: (value:boolean)=>void;
};
export function VaultSetup(props:Props) {
  const [set, select] = useState<Recording>(2);
  return <RecordingBoard key={set} {...props} set={set} select={select}/>;
}
function RecordingBoard({wallets, release, busy, setBusy, merchant, set, select}:
  Props & {set:Recording; select:(value:Recording)=>void}) {
  const [state, setState] = useState<Awaited<ReturnType<typeof review>>>();
  const [notice, setNotice] = useState("Checking release and vault on Stellar Testnet…");
  const [hashes, setHashes] = useState<Partial<Record<Step, string>>>({});

  useEffect(() => {
    let current = true;
    async function check() {
      if (!release) throw new Error("Build the release WASM before building the preview.");
      const bytes = Uint8Array.from(atob(release), ch => ch.charCodeAt(0));
      const plan = deployment(wallets.Merchant, wallets.Treasury, bytes);
      if (merchant) setHashes({upload: receipt(plan, "upload", set)?.hash, deploy: receipt(plan, "deploy", set)?.hash, register: receipt(plan, "register", set)?.hash});
      const result = await review(plan, merchant, set);
      if (current) {
        setState(result);
        setNotice("");
      }
    }
    check().catch(error => { if (current) setNotice(message(error)); });
    return () => { current = false; };
  }, [wallets, release, merchant, set]);

  async function submit() {
    if (!merchant || !state || busy || state.stage === "verified") return;
    const {plan, stage} = state;
    const address = plan.merchant;
    setBusy(true);
    setNotice("Connecting to Merchant in Varial…");
    try {
      const wallet = await checkWallet(address, true);
      setNotice("Simulating on Stellar Testnet…");
      const tx = stage === "register" ? await prepareRegistration(server, plan, set)
        : await prepareStep(server, plan, stage);
      await checkWallet(address, false);
      if (receipt(plan, stage, set)) throw new Error("Refresh to check the original submission.");
      setNotice(label(stage,set) + " · Review in Varial · Max fee " + (Number(tx.fee) / 1e7).toFixed(7) + " test XLM");
      const signed = await wallet.signTransaction(tx.toXdr(), {address, networkPassphrase});
      if (signed.error || !signed.signedTxXdr) throw new Error("Signing cancelled or declined by Varial.");
      if (signed.signerAddress && signed.signerAddress !== address) throw new Error("Unexpected signer.");
      const hash = verifySigned(tx, signed.signedTxXdr);
      await checkWallet(address, false);
      if (receipt(plan, stage, set)) throw new Error("Refresh to check the original submission.");
      localStorage.setItem(key(plan, stage, set), JSON.stringify({hash, until: Number(tx.timeBounds!.maxTime)}));
      setHashes(previous => ({...previous, [stage]: hash}));
      setNotice("Checking confirmation on Stellar Testnet…");
      setState(undefined);
      const result = await server.sendTransaction(new Transaction(signed.signedTxXdr, networkPassphrase));
      if (result.hash !== hash) throw new Error("Transaction hash mismatch. Refresh to check the original hash.");
      if (result.status === "ERROR") {
        localStorage.removeItem(key(plan, stage, set));
        throw new Error("Stellar rejected the transaction. Refresh to recheck the account.");
      }
      setState(await review(plan, merchant, set, true));
      setNotice("");
    } catch (error) {
      setNotice(message(error));
    } finally {
      setBusy(false);
    }
  }

  const rows = state?.rows ?? [];
  const paid = rows.filter(row=>row.status === "Paid" || row.status === "Refund issued");
  const sum = (items: typeof rows) => formatAmount(items.reduce((total,row)=>total+BigInt(row.units),0n));
  const open = rows.filter(row=>row.status === "Open").length;
  return <div className="vaultSetup">
    {set === 3 && <button className="link" disabled={busy} onClick={()=>select(2)}>← Recording 02</button>}
    <div role="status">{notice}</div>
    {state && rows.length > 0 && <>
      <div className="trustControls">
        <div className="trustAccount">
          <h2>Recording 0{set} <span>{sum(rows)} USDC</span></h2>
          <p>{state.stage === "register" ? merchant ?
            "5 drafts · One register_many approval in Varial. Only the test XLM fee applies." :
            "Awaiting Merchant registration. No USDC moves during registration." :
            "5 invoices registered · "+open+" open · "+paid.length+" paid"}</p>
        </div>
        {state.later && <button className="link" disabled={busy} onClick={()=>select(3)}>
          {state.later === "register" ? "Preview Recording 03" : "View Recording 03"} →
        </button>}
        {merchant && state.stage === "register" &&
          <button className="primary" disabled={busy} onClick={submit}>{label("register",set)}</button>}
      </div>
      <InvoiceBoard rows={rows}/>
      <div className="vaultFigures">
        <div>Recording 0{set} collected<strong>{sum(paid)} USDC</strong></div>
        <div>All sets collected<strong>{formatAmount(state.collected)} USDC</strong></div>
        <div>Held in vault<strong>{formatAmount(state.held)} USDC</strong></div>
      </div>
      {paid.length > 0 && <div className="receiptDigest">
        <h2>Recording 0{set} receipt summary</h2>
        <p>{paid.length} settled invoices · {sum(paid)} USDC gross</p>
        <p>{paid.map(row=>row.label+" "+formatAmount(BigInt(row.units))).join(" · ")}</p>
        <p>Unlock the Customer statement for transaction hashes and allocation receipts.</p>
      </div>}
      {open > 0 && <p>Choose Customer in Varial and PayTag, then select Unlock with Varial.</p>}
    </>}
    {state && !rows.length && merchant && state.stage !== "verified" &&
      <button className="primary" disabled={busy} onClick={submit}>{label(state.stage,set)}</button>}
    {state && <div className="vaultAddress">
      <span>{rows.length ? "Soroban vault" : "Expected contract ID"}</span>
      <code>{state.plan.vault.contractId()}</code>
    </div>}
    {hashes.register && <><p>Recording 0{set} registration transaction</p><code>{hashes.register}</code></>}
    {hashes.upload && <><p>Upload transaction</p><code>{hashes.upload}</code></>}
    {hashes.deploy && <><p>Deployment transaction</p><code>{hashes.deploy}</code></>}
    <details>
      <summary>Review vault settings</summary>
      <p>Treasury</p><code>{wallets.Treasury}</code>
      <p>Release WASM SHA-256</p><code>{RELEASE_SHA256}</code>
      <p>Testnet ceiling of 5 payments and 5 registrations per batch. Private checkout allows up to five invoices.</p>
    </details>
  </div>;
}
