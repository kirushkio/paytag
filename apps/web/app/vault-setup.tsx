"use client";

import { useEffect, useState } from "react";
import { Transaction, rpc } from "@stellar/stellar-sdk";
import {
  deployment, networkPassphrase, prepareStep, RELEASE_SHA256, type Plan,
} from "../../../packages/stellar/src/deployment";
import { TESTNET } from "../../../packages/stellar/src/network";
import { checkWallet, verifySigned } from "./trustline";
import type { Wallets } from "./trustline-panel";

import { nextStage, prepareRegistration, invoices, recording02Due } from "../../../packages/stellar/src/registration";
import { formatAmount } from "../../../packages/domain/src/money";

type Step = keyof typeof labels;
const server = new rpc.Server(TESTNET.rpc, {timeout: 20000});
const labels = {upload: "Upload release WASM", deploy: "Deploy vault", register: "Register Recording 02"};
const key = (plan: Plan, step: Step) => "paytag:testnet:" + plan.vault.contractId() + ":" + (step === "register" ? "recording02" : step);

function receipt(plan: Plan, step: Step): {hash: string; until: number} | null {
  const stored = localStorage.getItem(key(plan, step));
  if (!stored) return null;
  const data = JSON.parse(stored);
  if (!/^[0-9a-f]{64}$/.test(data.hash) || !Number.isSafeInteger(data.until)) {
    throw new Error("Invalid transaction receipt.");
  }
  return data;
}

async function review(plan: Plan, wait = false) {
  let stage = await nextStage(server, plan, 2);
  // Keep a signed attempt locked until the ledger proves success, failure or expiry.
  if (stage !== "verified") {
    const attempt = receipt(plan, stage);
    if (attempt) {
      for (let i = 0; ; i++) {
        const tx = await server.getTransaction(attempt.hash);
        if (tx.status === "FAILED" || (tx.status === "NOT_FOUND" && tx.latestLedgerCloseTime > attempt.until)) {
          localStorage.removeItem(key(plan, stage));
          throw new Error("Transaction failed or expired. Refresh to check before retrying.");
        }
        if (tx.status === "SUCCESS") {
          const next = await nextStage(server, plan, 2);
          if (next === stage) throw new Error("Awaiting ledger update. Refresh to check confirmation.");
          stage = next;
          break;
        }
        if (!wait || i === 8) throw new Error("Confirmation pending. Refresh to recheck the original hash.");
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }
  }
  return {plan, stage};
}

function message(error: unknown) {
  return error instanceof Error && !(error instanceof TypeError)
    ? error.message.slice(0, 220) : "Could not reach Varial or Testnet. Refresh to recheck.";
}

export function VaultSetup({wallets, release, busy, setBusy}: {
  wallets: Wallets; release: string; busy: boolean; setBusy: (value: boolean) => void;
}) {
  const [state, setState] = useState<Awaited<ReturnType<typeof review>>>();
  const [notice, setNotice] = useState("Checking release and vault on Stellar Testnet…");
  const [hashes, setHashes] = useState<Partial<Record<Step, string>>>({});

  useEffect(() => {
    let current = true;
    async function check() {
      if (!release) throw new Error("Build the release WASM before building the preview.");
      const bytes = Uint8Array.from(atob(release), ch => ch.charCodeAt(0));
      const plan = deployment(wallets.Merchant, wallets.Treasury, bytes);
      setHashes({upload: receipt(plan, "upload")?.hash, deploy: receipt(plan, "deploy")?.hash, register: receipt(plan, "register")?.hash});
      const result = await review(plan);
      if (current) {
        setState(result);
        setNotice("");
      }
    }
    check().catch(error => { if (current) setNotice(message(error)); });
    return () => { current = false; };
  }, [wallets, release]);

  async function submit() {
    if (!state || busy || state.stage === "verified") return;
    const {plan, stage} = state;
    const address = plan.merchant;
    setBusy(true);
    setNotice("Connecting to Merchant in Varial…");
    try {
      const wallet = await checkWallet(address, true);
      setNotice("Simulating on Stellar Testnet…");
      const tx = stage === "register" ? await prepareRegistration(server, plan, 2)
        : await prepareStep(server, plan, stage);
      await checkWallet(address, false);
      if (receipt(plan, stage)) throw new Error("Refresh to check the original submission.");
      setNotice(labels[stage] + " · Review in Varial · Max fee " + (Number(tx.fee) / 1e7).toFixed(7) + " test XLM");
      const signed = await wallet.signTransaction(tx.toXdr(), {address, networkPassphrase});
      if (signed.error || !signed.signedTxXdr) throw new Error("Signing cancelled or declined by Varial.");
      if (signed.signerAddress && signed.signerAddress !== address) throw new Error("Unexpected signer.");
      const hash = verifySigned(tx, signed.signedTxXdr);
      await checkWallet(address, false);
      if (receipt(plan, stage)) throw new Error("Refresh to check the original submission.");
      localStorage.setItem(key(plan, stage), JSON.stringify({hash, until: Number(tx.timeBounds!.maxTime)}));
      setHashes(previous => ({...previous, [stage]: hash}));
      setNotice("Checking confirmation on Stellar Testnet…");
      setState(undefined);
      const result = await server.sendTransaction(new Transaction(signed.signedTxXdr, networkPassphrase));
      if (result.hash !== hash) throw new Error("Transaction hash mismatch. Refresh to check the original hash.");
      if (result.status === "ERROR") {
        localStorage.removeItem(key(plan, stage));
        throw new Error("Stellar rejected the transaction. Refresh to recheck the account.");
      }
      setState(await review(plan, true));
      setNotice("");
    } catch (error) {
      setNotice(message(error));
    } finally {
      setBusy(false);
    }
  }

  return <div className="vaultSetup">
    <div className="trustControls">
      <div className="trustAccount">
        <strong>{state?.stage === "verified" ? "Recording 02 · 5 invoices verified" :
          state?.stage === "register" ? "Recording 02 · 10 previous invoices paid" : "Testnet vault deployment"}</strong>
        <p>{state?.stage === "verified" ? "Switch to Customer in Varial and PayTag, then choose Unlock with Varial." : "Merchant signs one register_many on Test Net. Only the XLM network fee applies. No USDC moves."}</p>
      </div>
      {state && state.stage !== "verified" &&
        <button className="primary" disabled={busy} onClick={submit}>{labels[state.stage]}</button>}
    </div>
    <div role="status">{notice}</div>
    {state && <>
      <p>{["register", "verified"].includes(state.stage) ? "Contract ID" : "Expected contract ID"}</p>
      <code>{state.plan.vault.contractId()}</code>
    </>}
    {state && ["register", "verified"].includes(state.stage) && <details>
      <summary>Review 5 invoices · 4.00 USDC total</summary>
      {invoices(state.plan, 2).map((item,i) => <p key={item.name}>
        REC-20{i+1} · {item.name} · {formatAmount(item.units)} USDC · Route <code>{item.id.toString()}</code>
      </p>)}
      <p>Due {recording02Due} · Full payments only</p>
    </details>}
    {hashes.register && <><p>Recording 02 registration transaction</p><code>{hashes.register}</code></>}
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
