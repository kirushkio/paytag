# Recording walkthrough

Open [PayTag Batch](https://paytag-su4r.onrender.com/). Allow Render Free a minute to wake. Use **Try Demo** for repeat takes. Use **Live Wallet App** only for the real Testnet recording.

## Try Demo

Choose **Merchant → Create Invoice** and enter the examples below, or use **Load 5 examples** for the 4.00 USDC sample set. Click **Register Invoices**. Inspect the Open rows, then choose **Unlock demo statement → Select all → Review selection → Pay Demo → Approve once**. Expand a receipt and click **View Merchant dashboard → View Treasury**. Reset the demo for another take.

This is a simulated wallet and vault with separate routes and in-memory receipts. The demo never submits a transaction or generates a Testnet hash.

## Live Wallet App · Custom invoices

Choose **Live Wallet App** from the homepage. Use the configured accounts on Varial Test Net. Keep wallet unlock screens out of the recording. Leave Recording 03 untouched.

| Example name | USDC |
|---|---:|
| Studio | 0.25 |
| Music | 0.25 |
| Lab | 0.50 |
| Sports | 0.25 |
| Printing | 0.25 |
| **Total** | **1.50** |

1. Check that the Customer has at least 1.50 available Testnet USDC and enough XLM for the network fee. Select **Merchant** in both Varial and PayTag. Leave the presets collapsed.
2. Under **Create Invoice**, enter a name, amount and future due date. Click **Add Invoice** for each row. The deadline is 23:59:59 UTC on the selected day. Capture five Draft rows, unique W routes and the 1.50 USDC total. Switching roles or reloading discards unsaved drafts.
3. Only when ready to record, click **Register Invoices**. Check the Merchant, Test Net, vault and one `register_many` call with five drafts and no USDC transfer. Approve once. Capture the registration hash, ledger and five Open rows. If uncertain, use **Check registration** or unlock the private board before retrying.
4. Select **Customer** in both places. Choose **Unlock with Varial** and sign the view-only message. Refresh if indexing is pending. Choose **Select all → Review selection**. When more than one registration is open, choose a row and **Select group**. Capture the five matching W routes, 1.50 USDC total and one `pay_batch`.
5. Only after checking the details, click **Pay 1.50 USDC with Varial**. Verify Customer, Test Net, one batch and the amount. Approve once. Capture **Payment verified**, Paid rows, receipt, ledger, transaction hash and allocation IDs. For uncertain confirmation, refresh or recover the existing hash. Never repeat a payment for a retake.
6. Choose **Lock statement**. Switch both places to **Merchant → Unlock board with Varial**. Sign only the view message. Match the Paid rows and expand the newest receipt to show the hash, ledger and individual allocations. Lock again, switch to **Treasury**, unlock the board with its own view message, and capture collections and holdings.

The Merchant and Treasury boards are read-only after unlocking. Only the Customer can check out. One registration creates one payment group. Pay up to five unexpired invoices in that group per checkout.

## Live Wallet App · Recording 02 is paid

The five Recording 02 invoices settled in one 4.00 USDC payment on Testnet ledger 6403025. Keep all 15 paid invoices and four receipts. To show the existing result, select **Merchant** or **Treasury**, expand the presets and capture the Recording 02 board. To show the real receipt, choose **Customer** in both Varial and PayTag. Choose **Unlock with Varial** and sign only the view message. Look for the 4.00 USDC receipt at ledger 6403025. Do not pay again.

## Presets

Merchant and Treasury can expand **Recording 02 and 03 · Preset invoices and vault** to inspect the existing sets. Previewing Recording 03 does not sign or submit anything. It is separate from custom invoices. The custom walkthrough requires no preset registration.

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
