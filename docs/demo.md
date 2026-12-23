# Recording walkthrough

Open [PayTag Batch](https://paytag-su4r.onrender.com/). Allow Render Free a minute to wake. Use **Try Demo** for repeat takes. Use **Live Wallet App** only for the real Testnet recording.

## Try Demo

1. **Merchant** — review the five drafts and demo Soroban vault. Click **Register 5 invoices**. Expand Library and Laboratory to compare their W routes.
2. **Customer** — click **Unlock demo statement → Select all → Review selection**. Check 4.00 USDC. Choose **Pay Demo → Approve once** in simulated Varial.
3. **PayTag** — watch the single simulated pay_batch match tagged transfers to allocations. Expand the receipt lines and choose **View dashboard**.
4. **Treasury** — choose **View Treasury**. Confirm 4.00 USDC collected, five held allocations and one receipt. Use **Reset demo** to start over.

The demo uses its own fixture vault, synthetic routes and in-memory receipts. It never connects to Varial or writes to the live statement.

## Live Wallet App · Recording 02 is paid

The five Recording 02 invoices settled in one 4.00 USDC payment on Testnet ledger 6403025. Keep all 15 paid invoices and four receipts. To show the existing result, select **Merchant** or **Treasury** and capture the Recording 02 board. To show the real receipt, choose **Customer** in both Varial and PayTag. Choose **Unlock with Varial** and sign only the view message. Look for the 4.00 USDC receipt at ledger 6403025. Do not pay again.

## Optional live retake · Recording 03

Use **Try Demo** for unlimited rehearsals. Recording 03 is a separate set with new IDs, routes and group. Previewing the drafts requests no signature. Only verified registration adds them to checkout.

| Fee | USDC | Paid reference | New reference | New route tag |
|---|---:|---|---|---|
| Tuition | 2.00 | REC-201 | REC-301 | 16855686172736700551 |
| Examination | 0.75 | REC-202 | REC-302 | 12939573039896209697 |
| Library | 0.50 | REC-203 | REC-303 | 6026997378654506702 |
| Laboratory | 0.50 | REC-204 | REC-304 | 12588615071409081023 |
| Transportation | 0.25 | REC-205 | REC-305 | 13272419733840130983 |

Due 15 April 2027 at 12:00 UTC. Verify vault `CAXGUYMOAYK6BV3KDXP2Y4J2DQ5JAXZMHBS5Z4JTTB2PPMWOCG6RGZEX`. Keep wallet unlock and credentials out of frame. Reject unexpected networks, signers, amounts, methods or additional transaction approvals.

1. **Balance.** Select Customer on Test Net and check for at least 4.00 available USDC plus fee XLM. If short, use the [Circle faucet](https://faucet.circle.com/) with Stellar Testnet and the public Customer address. Refresh the balance.
2. **Merchant screenshot before registration.** Choose Merchant in Varial and in **Live Wallet App → Testnet wallet role**. Choose **Preview Recording 03**. Capture all five Draft rows, 4.00 USDC and the vault. Expand a W route to compare its tag with the table.
3. **Registration.** Only when ready to record, click **Register Recording 03** once. Check one Merchant `register_many` with five invoices and no USDC transfer. Approve once. Capture the registration hash and five Open rows. If status is uncertain use Refresh and check the board again.
4. **Customer screenshot before payment.** Switch Varial and PayTag to Customer. Click **Unlock with Varial**. Sign only the view message. Refresh if indexing is pending. Capture **Open invoices → Select all → Review selection** with five REC-30x rows, distinct W routes, one `pay_batch` and 4.00 USDC. Stop if any detail differs.
5. **Payment.** Only when ready, click **Pay 4.00 USDC with Varial**. Verify Customer, Test Net, one `pay_batch`, five transfers totaling 4.00 USDC and at most 0.10 test XLM in fees. Approve once. Capture **Payment verified**, transaction hash, five Paid lines, transfer and allocation IDs, and zero outstanding. If confirmation is uncertain, refresh or recover by hash. Never resubmit for a retake.
6. **Treasury screenshot.** Choose **Lock statement → Treasury → View Recording 03**. Capture the paid board, 4.00 USDC collected for this set, receipt summary and actual managed holdings. With no other activity, expected gross collections and holdings are 22.00 USDC each.

Read-only rehearsal from the repository root checks the configured release and public roles. It simulates registration for drafts or checkout for a fully open and funded set. It cannot sign or submit.

```sh
node --env-file=apps/web/.env.local --use-env-proxy --use-system-ca scripts/rehearse.ts --03
```

## Backup evidence

1. Open [Verified Payments](https://paytag-su4r.onrender.com/judge-proof) without connecting a wallet. Render Free may need a minute to wake. Confirm 14.00 USDC settled and 0.00 outstanding.
2. Expand Batch 01. Library and Laboratory each paid 1.00 USDC using different route tags.
3. Inspect Batch 02 for three tagged transfers totaling 7.50 USDC.
4. Expand Batch 03. Compare the three equal 0.50 USDC allocations. Follow the Horizon link for ledger 6400979 and compare the hash with the [README](https://github.com/kirushkio/paytag#readme).
5. Use the receipts for repeat demonstrations. This historical snapshot covers the first ten settled invoices. No registration or wallet approval is required.

## Historical recording set · Paid

| Reference | Fee | USDC | Tag |
|---|---|---:|---|
| REC-101 | Art studio | 0.50 | 5587874033567678088 |
| REC-102 | Music room | 0.50 | 163637951967678831 |
| REC-103 | Field trip | 2.00 | 15841916687082514485 |
| REC-104 | Sports | 1.00 | 18186964877873933412 |
| REC-105 | Printing | 0.50 | 762043060853969335 |
