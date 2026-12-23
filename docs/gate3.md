# Gate 3 · Evidence replay

Run `npm run test:db -w @paytag/web` to exercise the local PostgreSQL projection. This test uses an isolated temporary database and the verified Gate 1 event references. It requires no wallet or hosted database.

The restart test posts the two-line payment, closes the database, opens it again and replays the same proof twice. Expected state is one receipt, two allocations and unchanged invoice balances. A repeated hash must match the receipt metadata and every route, amount and event ID. Truncated or conflicting evidence fails before the pending attempt is cleared. A separate test forces a failure on the second invoice and checks that both the receipt and the first allocation roll back.

This covers replay at the database boundary. Remaining work includes durable ingestion checkpoints, split-page event retrieval, gap detection, persistent write suspension for incomplete groups and projections for refunds and withdrawals. Hosted Supabase verification belongs to deployment.
