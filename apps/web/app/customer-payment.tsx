"use client";

import { useEffect, useState } from "react";
import { rpc, Transaction, scValToNative } from "@stellar/stellar-sdk";
import { deployment, networkPassphrase } from "../../../packages/stellar/src/deployment";
import { checkEvents, gateVault, prepareTwins, twinCall } from "../../../packages/stellar/src/gate-payment";
import { TESTNET } from "../../../packages/stellar/src/network";
import { checkWallet, verifySigned } from "./trustline";
import type { Wallets } from "./trustline-panel";

const server = new rpc.Server(TESTNET.rpc, {timeout: 20000});
type Attempt = {hash: string; intent: string; expiry: number};

export function CustomerPayment({wallets, release, busy, setBusy}: {
  wallets: Wallets; release: string; busy: boolean; setBusy: (value: boolean) => void;
}) {
  const address = wallets.Customer;
  const key = "paytag:testnet:" + gateVault + ":" + address;
  const [notice, report] = useState("");
  const [attempt, setAttempt] = useState<Attempt>();
  const [ready, setReady] = useState(false);
  const plan = () => deployment(wallets.Merchant, wallets.Treasury,
    Uint8Array.from(atob(release), ch => ch.charCodeAt(0)));

  async function confirm(record: Attempt, wait: boolean) {
    setAttempt(record);
    report("Checking the original payment on Testnet…");
    for (let i = 0; i < (wait ? 10 : 1); i++) {
      const result = await server.getTransaction(record.hash);
      if (result.status === "SUCCESS") {
        if (result.txHash !== record.hash || !result.returnValue ||
            scValToNative(result.returnValue) !== 20000000n) throw new Error("Check transaction evidence.");
        checkEvents(twinCall(plan(), address, record.intent, BigInt(record.expiry)),
          result.events.contractEventsXdr.flat().filter(e => e.type.name === "contract"));
        report("Payment verified · Library 1.00 + Laboratory 1.00 = 2.00 USDC · Ledger " + result.ledger);
        return;
      }
      if (result.status === "FAILED" || (result.status === "NOT_FOUND" &&
          result.latestLedgerCloseTime > record.expiry && result.oldestLedgerCloseTime < record.expiry - 300)) {
        localStorage.removeItem(key);
        report("Transaction failed or expired. Refresh to recheck before retrying.");
        return;
      }
      if (wait) await new Promise(resolve => setTimeout(resolve, 2000));
    }
    report("Confirmation pending. Refresh to recheck this hash.");
  }

  useEffect(() => {
    const saved = localStorage.getItem(key);
    if (!saved) { setReady(true); return; }
    confirm(JSON.parse(saved), false).catch(() => report("Verification incomplete. Check this hash before proceeding."));
  }, [key]);

  async function pay() {
    if (busy || !ready || localStorage.getItem(key)) return;
    setBusy(true);
    try {
      report("Checking Customer and simulating both transfers…");
      const wallet = await checkWallet(address, true);
      const {prepared, call} = await prepareTwins(server, plan(), address);
      await checkWallet(address, false);
      if (localStorage.getItem(key)) throw new Error("Refresh to check the existing payment.");
      report("Review one pay_batch in Varial · Fee up to " + (Number(prepared.fee) / 1e7).toFixed(7) + " test XLM");
      const signed = await wallet.signTransaction(prepared.toXdr(), {address, networkPassphrase});
      if (signed.error || !signed.signedTxXdr) throw new Error("Signing cancelled or declined by Varial.");
      if (signed.signerAddress && signed.signerAddress !== address) throw new Error("Unexpected signer.");
      const hash = verifySigned(prepared, signed.signedTxXdr);
      await checkWallet(address, false);
      if (localStorage.getItem(key)) throw new Error("Refresh to check the existing payment.");
      const record = {hash, intent: call.intentHex, expiry: Number(call.until)};
      localStorage.setItem(key, JSON.stringify(record));
      setReady(false);
      setAttempt(record);
      report("Submitting one Testnet payment…");
      const response = await server.sendTransaction(new Transaction(signed.signedTxXdr, networkPassphrase));
      if (response.hash !== hash) throw new Error("Hash mismatch. Check original payment.");
      await confirm(record, true);
    } catch (error) {
      report(error instanceof Error ? error.message.slice(0, 200) : "Refresh to check payment status.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="vaultSetup">
    <div className="trustControls">
      <div className="trustAccount">
        <strong>Gate 1 · Live Testnet payment</strong>
        <p>Library 1.00 USDC + Laboratory 1.00 USDC · Max fee 0.10 test XLM</p>
        <code>{gateVault}</code>
      </div>
      {!attempt && <button className="primary" disabled={busy || !ready} onClick={pay}>Pay 2.00 USDC</button>}
    </div>
    <div role="status">{notice}</div>
    {attempt && <code>{attempt.hash}</code>}
  </div>;
}
