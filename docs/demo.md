# Two-minute Testnet demo

[Open PayTag on Stellar Testnet](https://paytag-su4r.onrender.com/). Render Free may sleep. Open the site a minute or two before judging or recording and wait for the statement to load.

- Hosted startup verified by the operator with `[PAYTAG_VAULT_OK]` and `[PAYTAG_DB_OK] PostgreSQL TLS and schema ready.`
- Vault `CAXGUYMOAYK6BV3KDXP2Y4J2DQ5JAXZMHBS5Z4JTTB2PPMWOCG6RGZEX`
- Library + Laboratory · 2.00 USDC · Ledger 6395564 · [9cfa9ea34f6cc6b756dae0520088fd1df92e36911f4995b80cdeaf92bd05e24d](https://horizon-testnet.stellar.org/transactions/9cfa9ea34f6cc6b756dae0520088fd1df92e36911f4995b80cdeaf92bd05e24d)
- Tuition + Examination + Transportation · 7.50 USDC · Ledger 6400645 · [125ddbdd0ca1aac057457f341c992dd7fc77f8ebd2d77ab4748129411fdfd6e7](https://horizon-testnet.stellar.org/transactions/125ddbdd0ca1aac057457f341c992dd7fc77f8ebd2d77ab4748129411fdfd6e7)

## Recording 01

The original five are paid. The new group uses stable tags, references REC-101 through REC-105 and a deadline of 15 January 2027 at 12:00 UTC. The Customer had 10.50 USDC available at verification. A 4.50 payment would leave 6.00 USDC. Fees use test XLM.

| Reference | Fee | USDC | Tag |
|---|---|---:|---|
| REC-101 | Art studio | 0.50 | 5587874033567678088 |
| REC-102 | Music room | 0.50 | 163637951967678831 |
| REC-103 | Field trip | 2.00 | 15841916687082514485 |
| REC-104 | Sports | 1.00 | 18186964877873933412 |
| REC-105 | Printing | 0.50 | 762043060853969335 |

### Merchant checkpoint before recording

1. Lock the private statement. Select **Merchant** in Varial on **Test Net** and in PayTag under **Testnet USDC setup**.
2. Expand **Review 5 recording invoices · 4.50 USDC total**. Capture the contract, tags and amounts. **Stop before Register 5 recording invoices.** Keep the wallet off camera.
3. After review, click that button once. Verify one Merchant `register_many` for this vault, five drafts and no USDC transfer. Reject anything unexpected. Approve only when ready. Save the hash and wait for **5 recording invoices verified**. Refresh if confirmation is pending.

### Customer checkpoint and recording

1. Switch Varial and PayTag to **Customer**, Test Net. Use **Unlock with Varial**. Check the origin and sign only the view message. Show the two original receipts and five open recording invoices.
2. Choose **Select all → Review selection**. Expand the rows and compare the tags. **Screenshot and stop before Pay 4.50 USDC with Varial.** Repeat this review freely. If suspended or pending, refresh and resolve the original attempt first.
3. Start recording before the payment. Explain how equal 0.50 amounts have distinct tags. When authorized, click Pay once. Verify Customer, Test Net, the vault, one `pay_batch`, five transfers totaling 4.50 and at most 0.10 test XLM. Reject discrepancies. Count actual transaction prompts separately from sign-in.
4. After confirmation show the new hash, five allocation pairs, both prior receipts and zero open. For retakes use the receipts. This set can settle only once.

For an unsigned rehearsal from the repository root with public roles and release WASM configured, run

```sh
node --env-file=apps/web/.env.local --use-env-proxy --use-system-ca scripts/rehearse.ts
```

Before registration this simulates registration only. After registration it checks all five are open and simulates checkout. It stops on paid rows.
