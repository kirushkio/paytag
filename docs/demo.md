# Two-minute Testnet demo

[Open PayTag on Stellar Testnet](https://paytag-su4r.onrender.com/). Render Free may sleep. Open the site a minute or two before judging or recording and wait for the statement to load.

- Hosted startup verified by the operator with `[PAYTAG_VAULT_OK]` and `[PAYTAG_DB_OK] PostgreSQL TLS and schema ready.`
- Vault `CAXGUYMOAYK6BV3KDXP2Y4J2DQ5JAXZMHBS5Z4JTTB2PPMWOCG6RGZEX`
- Gate 1 · Ledger 6395564 · [9cfa9ea34f6cc6b756dae0520088fd1df92e36911f4995b80cdeaf92bd05e24d](https://horizon-testnet.stellar.org/transactions/9cfa9ea34f6cc6b756dae0520088fd1df92e36911f4995b80cdeaf92bd05e24d)

Record the existing statement. It shows two real equal-value payments and three different amounts without issuing duplicate invoices. Rehearse through the screenshot checkpoint only. Record the final payment once, if authorized.

| Time | Action |
|---|---|
| 0:00 | Show the public five-fee example totaling 9.50 USDC. Explain that Library and Laboratory both cost 1.00 USDC and have distinct tags. |
| 0:20 | Select Customer in Varial on Test Net. Unlock privately. Check the site origin and sign only the view message. This is separate from payment approval. |
| 0:40 | Show the 2.00 USDC Gate 1 receipt and both allocation IDs. Choose **Select all → Review selection** in the private statement. |
| 1:00 | **Screenshot checkpoint.** Capture the review with three fees, 7.50 USDC and the 0.10 test XLM maximum. Stop before pressing Pay. Check the routes below. Keep wallet and session details off screen. |
| 1:20 | Only after separate approval to proceed, choose **Pay 7.50 USDC with Varial** once. Verify Test Net, Customer, vault, one pay_batch and the amounts. Reject discrepancies or extra signing requests. |
| 1:45 | Wait for reconciliation. Show the new hash, three transfer/allocation pairs, 7.50 receipt and unchanged Gate 1 receipt. Refresh and show zero open fees. If pending, refresh only. Never retry for another take. |

| Invoice | USDC | Tag |
|---|---:|---|
| Tuition | 5.00 | 4262205668486519744 |
| Examination | 2.00 | 6897776364166304945 |
| Transportation | 0.50 | 1695017776983241962 |

Before payment, reproduce the unsigned simulation from the repository root with the release WASM and public roles configured.

```sh
node --env-file=apps/web/.env.local --use-env-proxy --use-system-ca scripts/rehearse.ts
```

After settlement use the receipts for further takes. The rehearsal expects the original three open invoices.
