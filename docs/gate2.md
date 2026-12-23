# Gate 2 private statement

The public five-invoice demo uses synthetic labels, amounts and sample addresses. The separate private statement belongs to the configured Testnet Customer and Gate 1 vault. The demo uses the same five example fees as the original registration. The live balance starts with Library and Laboratory paid, 7.50 USDC outstanding, and a limit of two invoices per payment. No new invoices or transfers are created during setup.

## Supabase setup

Use Node 24.22 or newer. Install dependencies and run `npm run build:vault` from the repository root before building the web app. The release WASM and the original public Stellar role addresses must match the Gate 1 deployment.

Keep `TESTNET_CUSTOMER`, `TESTNET_MERCHANT` and `TESTNET_TREASURY` in `apps/web/.env.local`. Add one server-only setting, `DATABASE_URL`, using the PostgreSQL URI under **PayTag Batch → Connect → Session pooler** in Supabase. Copy the actual host shown there. The URI has this form.

```dotenv
DATABASE_URL=postgresql://postgres.wbxgrwezwfszfbcfpfgz:URL_ENCODED_PASSWORD@POOLER_HOST:5432/postgres
```

Replace the password placeholder with the database password, percent-encoding reserved characters locally. The HTTPS project URL and API keys are unnecessary for this PostgreSQL driver. Never prefix the database variable with NEXT_PUBLIC_. Never paste connection strings into chat, logs, commits or shell arguments. For hosting use the same variable names in a private server environment and redeploy. The public wallet addresses are embedded at build time.

The first database connection initializes [the schema](../apps/web/server/schema.sql) with additive SQL. The app uses the database owner connection, which bypasses RLS. Keep the paytag schema outside the exposed Supabase Data API schemas. The server restricts reads by session and scope. Hosted production hardening should separate migration and runtime credentials.

For one-machine development without a hosted connection, set `PAYTAG_LOCAL_DB=1`. This runs embedded PostgreSQL in the ignored `apps/web/.paytag/db` directory. Only one process can use it at a time. Omit this flag on hosting. A configured DATABASE_URL takes precedence and connection failure never falls back to local data.

Stop the web server before running the local sync. In the repository root run

```sh
npm run db:sync -w @paytag/web
npm run build
npm start
```

Sync creates the private tables, seeds the five rows once and reconciles the Gate 1 hash. The initial expected counts are five invoices, two paid, one receipt. The active database is identified in sync output and on the unlocked page. Switching storage creates an independent database. Recover any later payments by their transaction hashes before checkout. The original Gate 1 receipt has a pinned, verified historical snapshot for when ledger 6395564 is outside RPC retention.

## Customer flow

1. Open the app in a normal browser tab with Varial set to the Customer account on Test Net. Choose **Unlock with Varial**. Check the site origin, account and view-only purpose before signing the message. A single-use challenge expires in three minutes. The HTTP-only session expires in fifteen minutes.
2. Review **Paid invoices**, expand the batch for transfer and allocation IDs, or use **Print receipts**. The ledger link opens Horizon. The public sample page remains available after **Lock statement**.
3. Choose one or two open fees, then **Review selection**. Confirm the selected routes, USDC total and XLM network fee. Choosing the payment button simulates the batch and requests a single Varial payment signature. The fee ceiling is 0.10 test XLM.
4. After a timeout or reload, unlock again and choose **Refresh**. PayTag checks the saved transaction hash. If needed use **Recover a payment by transaction hash**. Do not approve another payment while the first is unresolved.

## Verification and boundaries

Only the browser sends the signed transaction to Stellar. Before that submission the server stores the hash and expiry of the checked unsigned transaction. One outstanding reservation per statement prevents concurrent submissions. A crash before broadcast can leave a temporary reservation until ledger expiry. Confirmation requires a successful transaction with the configured source, exact authorization tree, registered routes, expected units and complete ordered events. The transaction metadata and indexed events must match. Receipts and allocations commit together, with unique constraints against replay and cross-credit. Pending status is recovered on demand, without a background worker.

The scope is the original five full-payment invoices on one Testnet vault. No general invoice editor, additional customers, partial checkout, automatic historical indexing or refund projection is included. These synthetic labels and public Testnet transaction details are unsuitable for confidential student data.

Run `npm run test:db -w @paytag/web` for isolated database tests. Run `npm test`, `npm run typecheck` and `npm run test:browser` for the remaining JavaScript checks. Browser tests simulate the extension and private session responses.

## Verification status

Local preview verified on port 3000. The local PostgreSQL statement contained five invoices, one receipt and two allocations matching the original Stellar RPC evidence at ledger 6395564. Open fees totaled 7.50 USDC and no submission was pending. Browser coverage uses simulated Varial and private API responses. A live wallet sign-in remains unverified.

**Hosted Supabase verification is pending until deployment.** Configure DATABASE_URL only in the hosting environment and leave PAYTAG_LOCAL_DB disabled there. Verify TLS connectivity, schema permissions and receipt counts before enabling hosted checkout. Local work does not require hosted credentials.
