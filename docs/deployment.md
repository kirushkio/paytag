# Deployment checklist

[Open PayTag on Stellar Testnet](https://paytag-su4r.onrender.com/). Render Free may sleep. Open the site a minute or two before judging or recording and wait for the statement to load.

- Hosted startup verified by the operator with `[PAYTAG_VAULT_OK]` and `[PAYTAG_DB_OK] PostgreSQL TLS and schema ready.`
- Vault `CAXGUYMOAYK6BV3KDXP2Y4J2DQ5JAXZMHBS5Z4JTTB2PPMWOCG6RGZEX`
- Library + Laboratory · 2.00 USDC · Ledger 6395564 · [9cfa9ea34f6cc6b756dae0520088fd1df92e36911f4995b80cdeaf92bd05e24d](https://horizon-testnet.stellar.org/transactions/9cfa9ea34f6cc6b756dae0520088fd1df92e36911f4995b80cdeaf92bd05e24d)
- Tuition + Examination + Transportation · 7.50 USDC · Ledger 6400645 · [125ddbdd0ca1aac057457f341c992dd7fc77f8ebd2d77ab4748129411fdfd6e7](https://horizon-testnet.stellar.org/transactions/125ddbdd0ca1aac057457f341c992dd7fc77f8ebd2d77ab4748129411fdfd6e7)

- Recording 01 · 4.50 USDC · Ledger 6400979 · [9ee69d92f2f87f379b9d8cf3881f9ace0dd1158345a47e4ecc58a1cb61176f0c](https://horizon-testnet.stellar.org/transactions/9ee69d92f2f87f379b9d8cf3881f9ace0dd1158345a47e4ecc58a1cb61176f0c)

## Judge access

Deploy main with the existing service commands and environment. Confirm both startup markers and reconciliation against current ledger history. After Recording 02 the baseline is 15 paid invoices and four receipts. The startup schema adds a private registration table and a nullable registration hash to invoices. Preserve this database for all future deployments. Open [Verified Payments](https://paytag-su4r.onrender.com/judge-proof) in a signed-out browser. The backup should show 14.00 USDC paid. The homepage should offer only Try Demo and Live Wallet App. Verify that a demo checkout leaves the private statement and public proof unchanged. The static snapshot does not change on database refresh. Only publish additional public evidence after verification and approval. Private wallet access is at /customer.

## Recreate the service

1. In Render select **New → Web Service → Git Provider → kirushkio/paytag**. Use branch **main**, Node runtime and the repository root. Select a region near the Supabase project.
2. Set **Build Command** to `npm ci --include=dev && npm run deploy:build`. Set **Start Command** to `npm run deploy:start`. Set **Health Check Path** to `/`. The build fetches the pinned release from Testnet if absent and verifies its checksum, contract settings and public account scope.
3. Under **Environment → Add Environment Variable** enter the following names. Copy the public Testnet values from the existing configuration. Enter the database value directly in the hosting secret field. Leave PAYTAG_LOCAL_DB unset.

| Name | Value |
|---|---|
| NODE_VERSION | 24.22.3 |
| TESTNET_CUSTOMER | Original Customer public G address |
| TESTNET_MERCHANT | Original Merchant public G address |
| TESTNET_TREASURY | Original Treasury public G address |
| DATABASE_URL | PayTag Batch Supabase Session pooler PostgreSQL connection, TLS, port 5432 |

4. Review pricing and service visibility before creating the service. The startup check refuses local storage, initializes private tables and performs a verified sync. Keep the schema outside Supabase exposed API schemas. Startup uses a database owner role for migration. Separate migration and runtime privileges before handling real customer data.
5. Confirm the log says Supabase, suspended is false and the [Gate 3 counts](gate3.md) agree. Check an unsigned private read returns HTTP 401. Run the [demo](demo.md) over HTTPS. The homepage health check alone does not verify reconciliation.
6. For unattended ingestion configure a scheduled job using the same release and environment. Run `npm run db:sync -w @paytag/web` every five minutes. Alert on nonzero exit. If using an independent checkout, run the release verification build first. Keep backups and monitor RPC retention.

Rollback by stopping checkout, preserving the database and restoring the last compatible build. Never disable TLS, reset the checkpoint or enable local fallback to mask a hosted failure. A Testnet reset requires a new verified deployment and isolated database scope.

## Render startup diagnostics

Keep the repository root as the service root. The workspace command runs in `apps/web`, so the checked release resolves to `target/wasm32v1-none/release/paytag_vault.wasm` at repository root. The hosted command refuses embedded storage and exits before starting Next if a required check fails.

In Render select **Logs**, search for `[PAYTAG_` and use the first failure after any success markers. The markers `PAYTAG_VAULT_OK` and `PAYTAG_DB_OK` confirm release loading and schema initialization respectively. No credential, URI, driver message or stack trace is needed.

| Code or suffix | Action |
|---|---|
| CONFIG | Set DATABASE_URL in the service runtime environment. Remove PAYTAG_LOCAL_DB entirely. |
| URI / PROJECT / MODE | Use Supabase Connect → Session pooler. Use port 5432, database postgres and the project-specific username. Paste the URI alone without surrounding quotes. Percent-encode the password once. Do not use transaction port 6543. |
| CONNECT_AUTH | Recheck the database user's password and username in the hosting secret field. |
| CONNECT_HOST / CONNECT_NETWORK / CONNECT_TIMEOUT | Check the current Session pooler host, project availability and whether Supabase network restrictions allow the Render service's outbound addresses. |
| CONNECT_TLS | Verify the session pooler hostname and chain. Sync and runtime load the [Supabase Root 2021 CA](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt) from apps/web/server alongside Node public roots. Renew before April 26, 2031. No Render certificate variable required. |
| SCHEMA_PRIVILEGE | Confirm the database role can create the private schema, tables and RLS policies. |
| WASM / VAULT | Check the root, build command and three public role values, then rebuild. |
| HEALTH / CONTRACT / PAGES / PROOF / GAP / AUDIT | Check Testnet RPC health, retained ledgers, contract state and [recovery procedures](gate3.md) before retrying. |
| PROJECTION / SYNC | Review receipt consistency and checkpoint status. Preserve existing data. |

The driver pins certificate and hostname verification, sets SNI, and uses unnamed queries. Only explicit connection fields reach pg, so URI options such as sslmode and sslrootcert cannot replace the TLS configuration. No PGSSLMODE or sslmode override is required. Never set NODE_TLS_REJECT_UNAUTHORIZED=0.
