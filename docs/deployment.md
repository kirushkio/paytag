# Deployment checklist

The release targets a long-running Node web service. The hosted database is pending deployment verification. The following is a Render example. No hosted service or paid resource is created by these instructions.

1. In Render select **New → Web Service → Git Provider → kirushkio/paytag**. Use branch **build/gate-3** or its merged commit, Node runtime and the repository root. Select a region near the Supabase project.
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
