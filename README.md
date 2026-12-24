# PayTag Batch

**One checkout. Multiple invoices. Automatic reconciliation on Stellar.**

[Open PayTag Batch](https://paytag-su4r.onrender.com/) · [Watch the 2:46 demo video](https://youtu.be/V3O5jt-vAAc)

## Problem

A merchant has five invoices for 0.50 USDC each. Three payments arrive for that amount. Which invoices can the merchant mark paid? A transaction hash identifies a transaction, but the amount alone cannot tell the merchant which bill the customer meant to settle. Matching wallet records to receipts and messages takes time and can leave the wrong invoice open.

## Solution

The Merchant registers each invoice with a unique muxed W-address. Each address combines the same Soroban vault with a different invoice tag. The Customer selects up to five invoices from one registration and approves one atomic `pay_batch` transaction in Varial. If any transfer fails, the entire batch rolls back.

PayTag verifies each tagged USDC transfer against its invoice and allocation before marking it **Paid**. Each invoice has its own allocation and receipt details under the shared transaction hash. The Merchant can check which bills were settled, and Treasury can see how much the vault still holds.

## Use cases beyond college

- **Rent and utilities** — Match equal monthly payments to a specific unit, service or billing period.
- **Subscriptions and SaaS** — Collect recurring fees and add-ons together while keeping each charge traceable.
- **Freelancers and agencies** — Let a client settle several project milestones in one checkout.
- **Marketplaces and B2B invoicing** — Match a buyer’s payment to multiple orders or purchase invoices from the same merchant.

## Try PayTag Batch

- **Try Demo** lets you create up to five invoices or load five examples. Practice registration, checkout, receipts and Treasury review with a simulated wallet. Reset for another take.
- **Live Wallet App** lets the configured Merchant create and register invoices on Stellar Testnet. The Customer unlocks the statement and pays up to five invoices from one registration. Merchant and Treasury can sign a view-only message to verify Paid rows and allocations. See the [recording guide](docs/demo.md).

Render Free may take a minute to wake up. The hosted deployment was verified with Supabase PostgreSQL and real Varial sign-in. Signing the view-only message unlocks the private statement without authorizing a payment.

## What the live demo shows

The [recorded checkout](https://youtu.be/V3O5jt-vAAc?t=62) took place after the public snapshot below. The Merchant registered **Library, Food, Studio, Dance and Lab** on Stellar Testnet ledger **6414119**. Each invoice was **0.25 USDC**. The Customer paid all five in one **1.25 USDC** transaction, verified on ledger **6414128**.

The Merchant board shows the paid invoices and zero open invoices. The Treasury summary in the source recording shows **26 paid invoices** across **7 batches**, with **21.00 USDC held**. That cumulative amount includes earlier payments. The latest checkout contributed 1.25 USDC.

## Historical Testnet evidence

[Verified Payments](https://paytag-su4r.onrender.com/judge-proof) is a read-only historical backup snapshot of **10 invoices, 3 batches and 14.00 USDC** settled, with **0.00 USDC outstanding** for those invoices. It excludes later live batches and simulated receipts.

### Verify the three historical batches

Open a batch to compare each invoice route with its transfer and allocation IDs. In the third batch, Art studio, Music room and Printing each cost 0.50 USDC. Distinct tags let the vault allocate each payment to the right invoice. Select a hash to inspect its Horizon transaction.

Vault contract · `CAXGUYMOAYK6BV3KDXP2Y4J2DQ5JAXZMHBS5Z4JTTB2PPMWOCG6RGZEX`

| Paid batch | USDC | Ledger | Transaction |
|---|---:|---:|---|
| Library + Laboratory | 2.00 | 6395564 | [9cfa9ea34f6cc6b756dae0520088fd1df92e36911f4995b80cdeaf92bd05e24d](https://horizon-testnet.stellar.org/transactions/9cfa9ea34f6cc6b756dae0520088fd1df92e36911f4995b80cdeaf92bd05e24d) |
| Tuition + Examination + Transportation | 7.50 | 6400645 | [125ddbdd0ca1aac057457f341c992dd7fc77f8ebd2d77ab4748129411fdfd6e7](https://horizon-testnet.stellar.org/transactions/125ddbdd0ca1aac057457f341c992dd7fc77f8ebd2d77ab4748129411fdfd6e7) |
| Art studio + Music room + Field trip + Sports + Printing | 4.50 | 6400979 | [9ee69d92f2f87f379b9d8cf3881f9ace0dd1158345a47e4ecc58a1cb61176f0c](https://horizon-testnet.stellar.org/transactions/9ee69d92f2f87f379b9d8cf3881f9ace0dd1158345a47e4ecc58a1cb61176f0c) |

### Verified allocations

| Invoice | Allocated USDC | Route tag | Allocation event |
|---|---:|---|---|
| Library | 1.00 | `14465872984186977060` | `0027468738219520000-0000000001` |
| Laboratory | 1.00 | `18222267106187372418` | `0027468738219520000-0000000003` |
| Tuition | 5.00 | `4262205668486519744` | `0027490560948400128-0000000001` |
| Examination | 2.00 | `6897776364166304945` | `0027490560948400128-0000000003` |
| Transportation | 0.50 | `1695017776983241962` | `0027490560948400128-0000000005` |
| Art studio | 0.50 | `5587874033567678088` | `0027491995467481088-0000000001` |
| Music room | 0.50 | `163637951967678831` | `0027491995467481088-0000000003` |
| Field trip | 2.00 | `15841916687082514485` | `0027491995467481088-0000000005` |
| Sports | 1.00 | `18186964877873933412` | `0027491995467481088-0000000007` |
| Printing | 0.50 | `762043060853969335` | `0027491995467481088-0000000009` |

The [public snapshot](apps/web/app/judge-proof/verified.json) contains only these selected Testnet records and their matching event IDs. It was checked against RPC transaction results, indexed events and vault state. Horizon history may expire. The public page makes no private statement request.

Customer checkout stays restricted to the configured Customer. Merchant and Treasury have separately authenticated, read-only invoice boards. These invoices cannot be paid again. Never share wallet credentials.

[Judge walkthrough](docs/demo.md) · [Gate 1 evidence](docs/gate1.md) · [Private statement](docs/gate2.md) · [Evidence recovery](docs/gate3.md) · [Deployment](docs/deployment.md)

## Local development

Use Node 24.22.3 and npm from the repository root. For the public sample alone run `npm ci`, then `npm run dev` and open [localhost:3000](http://localhost:3000).

For the original Testnet deployment, copy [the environment template](apps/web/.env.example) to `apps/web/.env.local` if absent. Set the three original public wallet addresses and PAYTAG_LOCAL_DB=1. Leave DATABASE_URL empty. Never commit wallet material, database credentials or signed transactions.

```sh
npm ci
npm run deploy:build
npm run db:sync -w @paytag/web
npm start
```

The release check downloads the deployed WASM when absent, verifies its pinned digest and checks the configured vault. A source build is available with Stellar CLI 30.1.0 and `npm run build:vault`. Use one local database process at a time. Stop the web server before running standalone sync. A complete deployment history within RPC retention is required for a fresh database.

Open `/customer`. Choose Customer in Varial, switch to Test Net and select **Unlock with Varial**. Sign the read-only message. Inspect the paid invoices and print the receipt. A separate payment signature is required to pay any remaining fee. After an interruption, refresh the private statement to recover the stored hash before attempting another payment.

## How settlement works

- [Vault](contracts/paytag-vault/src/lib.rs) checks the owner, network, token, group, intent, version, amount and expiry. Treasury withdrawals and refunds draw from individual allocations.
- [Checkout](packages/stellar/src/checkout.ts) simulates and checks the exact payment and transfer authorizations. The browser broadcasts after a durable hash reservation.
- [Ingestion](apps/web/server/ingest.ts) follows RPC pages, reconstructs transactions, checks token and vault evidence, and commits complete ranges with their checkpoints. Unverified ranges pause checkout. Refunds and withdrawals reduce held balances without rewriting the original receipt.
- [PostgreSQL](apps/web/server/schema.sql) isolates private records from anonymous access. The server verifies one-use wallet challenges and scopes sessions to individual roles. Local mode uses PGlite. The hosted app uses Supabase PostgreSQL with verified TLS.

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

The live demo runs on Stellar Testnet with one Merchant, one configured Customer and one Soroban vault. Try Demo uses a simulated wallet. Multi-customer selection and issuance are future work. Three simulation rounds covered sizes 1–5. The two-line, three-line and five-line payments have confirmed receipts. No mainnet, partial checkout, surplus returns or automatic archival backfill is enabled. See [deployment and rollback](docs/deployment.md) before hosting.
