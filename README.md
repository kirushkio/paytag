# PayTag Batch

**[Open PayTag Batch](https://paytag-su4r.onrender.com/)**

- **Try Demo** walks through Merchant registration, Customer checkout, PayTag reconciliation and Treasury holdings. The five invoices total 4.00 USDC. This simulation needs no wallet and resets locally.
- **Live Wallet App** uses Varial on Stellar Testnet. The Merchant board shows drafts and verified invoice status. Customer checkout only lists registered, unpaid invoices. Recording 02 settled on ledger 6403025. See the [recording guide](docs/demo.md) for the receipt and optional Recording 03 retake. Never share wallet credentials.

Render Free may take a minute to wake up.

## Historical Testnet evidence

[Verified Payments](https://paytag-su4r.onrender.com/judge-proof) is a separate read-only backup. Three verified Stellar Testnet payments settled **14.00 USDC** across ten invoices with **0.00 USDC outstanding**. Simulated receipts never appear here.

## Verify the batches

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

The [private statement](https://paytag-su4r.onrender.com/customer) remains restricted to the configured Customer. These invoices cannot be paid again. Never share wallet credentials.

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

This is a single-vault Testnet demo. Three simulation rounds covered sizes 1–5. The two-line, three-line and five-line payments have confirmed receipts. No mainnet, partial checkout, surplus returns, general multi-customer issuance or automatic archival backfill is enabled. See [deployment and rollback](docs/deployment.md) before hosting.
