# PayTag Batch

[Open PayTag on Stellar Testnet](https://paytag-su4r.onrender.com/). Render Free may sleep. Open the site a minute or two before judging or recording and wait for the statement to load.

- Hosted startup verified by the operator with `[PAYTAG_VAULT_OK]` and `[PAYTAG_DB_OK] PostgreSQL TLS and schema ready.`
- Vault `CAXGUYMOAYK6BV3KDXP2Y4J2DQ5JAXZMHBS5Z4JTTB2PPMWOCG6RGZEX`
- Gate 1 · Ledger 6395564 · [9cfa9ea34f6cc6b756dae0520088fd1df92e36911f4995b80cdeaf92bd05e24d](https://horizon-testnet.stellar.org/transactions/9cfa9ea34f6cc6b756dae0520088fd1df92e36911f4995b80cdeaf92bd05e24d)

PayTag lets a college distinguish two equal USDC fees in one Stellar transaction. Each invoice has a tagged vault address. One Varial payment signature authorizes the selected transfers, and the server checks the matching allocations before issuing a receipt.

**Stellar Testnet only.** Use synthetic records. The public five-invoice demo is read-only. Private checkout uses real Testnet transactions and accepts up to five open invoices. Do not transfer funds directly to a sample address.

[Two-minute demo](docs/demo.md) · [Verified payment](docs/gate1.md) · [Private statement](docs/gate2.md) · [Evidence recovery](docs/gate3.md) · [Deployment](docs/deployment.md)

## Reproduce the demo

| Invoice | USDC | Original private statement |
|---|---:|---|
| Tuition | 5.00 | Open |
| Examination | 2.00 | Open |
| Library | 1.00 | Paid |
| Laboratory | 1.00 | Paid |
| Transportation | 0.50 | Open |

The public example totals 9.50 USDC. The private statement reconciled two tagged transfers, two allocations and one 2.00 USDC batch at ledger 6395564. The initial outstanding amount is 7.50 USDC. The operator observed one signing prompt. [Inspect the transaction on Horizon](https://horizon-testnet.stellar.org/transactions/9cfa9ea34f6cc6b756dae0520088fd1df92e36911f4995b80cdeaf92bd05e24d).

Use Node 24.22.3 and npm from the repository root. For the public sample alone run `npm ci`, then `npm run dev` and open [localhost:3000](http://localhost:3000).

For the original Testnet deployment, copy [the environment template](apps/web/.env.example) to `apps/web/.env.local` if absent. Set the three original public wallet addresses and PAYTAG_LOCAL_DB=1. Leave DATABASE_URL empty. Never commit wallet material, database credentials or signed transactions.

```sh
npm ci
npm run deploy:build
npm run db:sync -w @paytag/web
npm start
```

The release check downloads the deployed WASM when absent, verifies its pinned digest and checks the configured vault. A source build is available with Stellar CLI 30.1.0 and `npm run build:vault`. Use one local database process at a time. Stop the web server before running standalone sync. A complete deployment history within RPC retention is required for a fresh database.

Choose Customer in Varial, switch to Test Net and select **Unlock with Varial**. Sign the read-only message. Inspect the paid invoices and print the receipt. A separate payment signature is required to pay any remaining fee. After an interruption, refresh the private statement to recover the stored hash before attempting another payment.

## How settlement works

- [Vault](contracts/paytag-vault/src/lib.rs) checks the owner, network, token, group, intent, version, amount and expiry. Treasury withdrawals and refunds draw from individual allocations.
- [Checkout](packages/stellar/src/checkout.ts) simulates and checks the exact payment and transfer authorizations. The browser broadcasts after a durable hash reservation.
- [Ingestion](apps/web/server/ingest.ts) follows RPC pages, reconstructs transactions, checks token and vault evidence, and commits complete ranges with their checkpoints. Unverified ranges pause checkout. Refunds and withdrawals reduce held balances without rewriting the original receipt.
- [PostgreSQL](apps/web/server/schema.sql) isolates private records from anonymous access. The server verifies one-use wallet challenges and scopes sessions to the demo customer. Local mode uses PGlite. Hosted Supabase verification is deferred to deployment.

## Checks

```sh
cargo test --locked
npm run typecheck
npm test
npm run test:db -w @paytag/web
npm run build
npx playwright install chromium
npm run test:browser
```

Build with the release and public role settings to exercise wallet browser tests. Browser tests simulate wallet interaction. Database tests use temporary stores and synthetic outflows. Run `npm run check:network` for a read-only network check. The original receipt verifier and sizing results are in [Gate 1](docs/gate1.md).

## Release boundaries

This is a single-vault Testnet demo. Three simulation rounds covered sizes 1–5. Only the original two-line payment has a confirmed receipt in the recorded evidence. No mainnet, partial checkout, surplus returns, general multi-customer issuance or automatic archival backfill is enabled. See [deployment and rollback](docs/deployment.md) before hosting.
