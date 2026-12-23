# Gate 3 · Evidence processing

The single-vault Testnet worker runs on private statement refresh, before reservation and via `npm run db:sync -w @paytag/web`. Run that command on a scheduler for unattended ingestion. Use the same built release, roles and hosted database as the web service. Keep local PGlite single-process.

## From ledger to receipt

1. Read the first unprocessed ledger from `paytag.checkpoint` or start at deployment ledger 6395435. Check retention, network, WASM and configuration.
2. Capture a fixed end ledger. Scan the vault in bounded ranges, following RPC event cursors through page boundaries. The ledger boundary is exclusive. A stalled cursor, missing history or duplicate event fails the scan.
3. Group by transaction hash in ledger order. Retrieve the transaction, recompute its hash and match successful metadata against all indexed vault and Circle events for that transaction. Payments also require exact source authorization, routes, transfer tags, amounts, allocations and batch total.
4. Store event XDR and IDs in `paytag.evidence`. Commit receipts, allocations, outflows and the next ledger together under a locked checkpoint. A crash before commit replays the range. Already posted receipts must match field for field.
5. Compare invoice terms, gross, refunds, allocation balances, managed holdings and actual USDC against the vault. A concurrent ledger update may require a fresh scan. Unexpected surplus also pauses checkout for review.

Refunds must return to the original payer. Withdrawals must reach the configured treasury. Action IDs, sequential versions, correct token, destination and remaining value are checked. Outflows never reopen an invoice. This reconciler observes actions and has no signing key.

## Operator recovery

On an evidence failure the range rolls back. A separate update sets `suspended` without advancing the checkpoint. Existing receipts remain readable. Checkout requires successful revalidation. Check RPC health and the last good ledger, then retry sync. Do not advance the cursor manually. For lost history restore a verified backup within retention or replay from a complete archival source before resuming. A fresh database cannot safely start from a lone receipt after the deployment ledger has expired. The demo supports the original five invoices. Unexpected vault operations, including cancellations outside this flow, require review.

Inspect counts from the private database as the operator.

```sql
select next_ledger, suspended, checked_at from paytag.checkpoint;
select count(*) from paytag.evidence;
select count(*),sum(total) from paytag.receipt;
select count(*),sum(units) from paytag.allocation;
select kind,count(*),sum(units) from paytag.outflow group by kind;
```

At the original demo state expect 10 events, one receipt and two allocations totaling 20000000 units in each projection. No live outflows are required. The database suite tests split pages, replay after restart, conflicting data, lost history, missing transfers, wrong destination, overdraw and recovery.

After ledger 6400645 the original statement has 17 events, two receipts and five allocations totaling 95000000 units. Recording 01 adds five registration events before checkout and eleven payment events if paid as a single batch. A clean replay can encounter registration and payment in one checkpoint window. It validates the payment against the manifest and commits registration before the allocation foreign keys. It never resets the previous checkpoint.

Recording 02 settled on ledger 6403025, bringing the private statement to fifteen paid invoices, four receipts and 18.00 USDC gross. Recording 03 uses its own references, group and routes. Drafts enter the private statement only after verified registration. Keep the same database and checkpoint. After registration, only deploy releases that recognize these routes.

## Custom registration

The private database stores the canonical invoice descriptions by transaction hash after verifying the exact Merchant signature, vault and registration arguments. The group hash binds names, amounts, dates and random route tags to the signed transaction. The browser submits only after this write succeeds. No signed envelope is stored. A saved description cannot grant a session or publish invoices.

The indexer matches every registered term, event and transaction before adding the invoices to the private statement. Registration and payment can share a checkpoint window. Preserve the registration table along with the receipts, evidence and checkpoints. The private names cannot be reconstructed from the chain alone. Use the same database for every deployment.
