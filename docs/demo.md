# Recording walkthrough

Open [PayTag Batch](https://paytag-su4r.onrender.com/). Allow Render Free a minute to wake. Use **Try Demo** for repeat takes. Use **Live Wallet App** only for the real Testnet recording.

## Try Demo

1. **Merchant** — review the five drafts and demo Soroban vault. Click **Register 5 invoices**. Expand Library and Laboratory to compare their W routes.
2. **Customer** — click **Unlock demo statement → Select all → Review selection**. Check 4.00 USDC. Choose **Pay Demo → Approve once** in simulated Varial.
3. **PayTag** — watch the single simulated pay_batch match tagged transfers to allocations. Expand the receipt lines and choose **View dashboard**.
4. **Treasury** — choose **View Treasury**. Confirm 4.00 USDC collected, five held allocations and one receipt. Use **Reset demo** to start over.

The demo uses its own fixture vault, synthetic routes and in-memory receipts. It never connects to Varial or writes to the live statement.

## Live Wallet App · Recording 02

| Invoice | Fee | USDC | Route tag |
|---|---|---:|---|
| REC-201 | Tuition | 2.00 | 16526521352802988807 |
| REC-202 | Examination | 0.75 | 6999981467047863988 |
| REC-203 | Library | 0.50 | 4155242625266551118 |
| REC-204 | Laboratory | 0.50 | 4122863615072248614 |
| REC-205 | Transportation | 0.25 | 1989269151797779995 |

Due 15 April 2027 at 12:00 UTC. Verify vault `CAXGUYMOAYK6BV3KDXP2Y4J2DQ5JAXZMHBS5Z4JTTB2PPMWOCG6RGZEX`. Keep wallet unlock and credentials out of frame. Reject any unexpected network, signer, amount, method or additional approval.

1. **Merchant checkpoint.** Start recording. Choose Merchant in Varial on Test Net. Open Live Wallet App and select Merchant under Testnet wallet role. Expand **Review 5 invoices · 4.00 USDC total**. Screenshot the draft list and contract before clicking **Register Recording 02**.
2. When ready, click **Register Recording 02** once. Verify one Merchant `register_many` with five drafts and no USDC transfer. Approve and save the registration hash. Wait for **Recording 02 · 5 invoices verified**.
3. **Customer checkpoint.** Switch Varial and the app to Customer. Choose **Unlock with Varial** and sign only the view message for this site. The ten earlier paid invoices must stay separate. Refresh if indexing is pending. Select all five new invoices and review the routes. Screenshot the 4.00 USDC total before clicking **Pay 4.00 USDC with Varial**.
4. When ready, click Pay once. Verify one Customer `pay_batch`, five transfers totaling 4.00 USDC, and a fee at most 0.10 test XLM. Approve once. Wait for verification and capture the new hash, five allocations and zero outstanding. If confirmation is uncertain, refresh and recover by hash. Never submit again for a retake.

Run the following from the repository root with the public roles and release WASM available for a read-only check. It simulates registration before the five invoices exist and checkout after verified registration. It cannot sign or submit.

```sh
node --env-file=apps/web/.env.local --use-env-proxy --use-system-ca scripts/rehearse.ts
```

## Backup evidence

1. Open [Verified Payments](https://paytag-su4r.onrender.com/judge-proof) without connecting a wallet. Render Free may need a minute to wake. Confirm 14.00 USDC settled and 0.00 outstanding.
2. Expand Batch 01. Library and Laboratory each paid 1.00 USDC using different route tags.
3. Inspect Batch 02 for three tagged transfers totaling 7.50 USDC.
4. Expand Batch 03. Compare the three equal 0.50 USDC allocations. Follow the Horizon link for ledger 6400979 and compare the hash with the [README](https://github.com/kirushkio/paytag#readme).
5. Use the receipts for repeat demonstrations. All ten invoices have settled. No registration or wallet approval is required.

## Historical recording set · Paid

| Reference | Fee | USDC | Tag |
|---|---|---:|---|
| REC-101 | Art studio | 0.50 | 5587874033567678088 |
| REC-102 | Music room | 0.50 | 163637951967678831 |
| REC-103 | Field trip | 2.00 | 15841916687082514485 |
| REC-104 | Sports | 1.00 | 18186964877873933412 |
| REC-105 | Printing | 0.50 | 762043060853969335 |
