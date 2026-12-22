# PayTag Batch implementation analysis

The critical test is whether a third party can pay two identical fees in one transaction and leave independently verifiable evidence for each. The five synthetic rows total 95,000,000 units. The first proof uses Library and Laboratory alone, each at 10,000,000 units. Always present the network fee separately in XLM.

## Authority and failure boundaries

- The wallet approves a single source-account invocation. Review the complete transaction, time bounds, fee ceiling and nested token authorizations against the original selection. No keys belong in the service.
- The vault enforces one group, freshness, amount policy, token, intent uniqueness and per-allocation spending. It has one shared balance. A W address encodes its base contract and a public routing number. It cannot identify a student or authorize access.
- The private database maps references to random, never-reused routes. A link grants time-limited read access to one statement. Owner actions require a separate single-use SEP-10 challenge and a separate wallet decision.
- Persist a prepared hash and reserve the source before submission. A timeout leaves the result unknown. Recover by that hash and on-chain intent, then verify complete metadata before issuing any receipt.
- A worker commits raw pages and cursors together. It may advance the contiguous watermark only after the full ledger is reconciled. Deduplicate by epoch and event ID. Verify payer, emitter, route, units, count, versions and total against the batch. Direct deposits remain separate even when the amount and tag match an invoice.

## Delivery order and release evidence

| Milestone | Features | Required observation |
| --- | --- | --- |
| Protocol | F02, F06, F09, F14 | Shared route vectors, live network and asset checks, local rollback, then a human-approved Testnet payment with two tagged transfers, two allocations and one batch |
| Vault | F02, F03, F08, F11 | Replay and stale versions fail. An outflow draws only from the original allocation and may go only to the payer or treasury |
| Projection | F07, F09, F10, F12, F13 | Replay a split transaction and a restart without duplicates, quarantine gaps and direct deposits, check balances at one ledger |
| Issuance | F01, F03, F04 | Isolate sessions and scopes with forced RLS. Preview the five rows, reject unsafe imports and activate in measured chunks |
| Checkout | F05, F06, F12, F14 | Rebuild the preview, measure wallet prompts and resources, resume after a lost response and verify each receipt independently |

Use synthetic data and Testnet only. The maximum of five is a protocol ceiling. Enable a live size only after repeated measurements with 20% headroom. Keep partial checkout hidden until the full T12 flow passes. Keep surplus returns disabled. A release requires the wallet build, deployment epoch and ledger, WASM digest, verified manifest, transaction hash, event IDs, prompt count, independent RPC verification and a clean-clone run.

## Specification details to check during integration

- The Protocol 30 Stellar Asset Contract appends the asset name to transfer topics. Tagged transfers include a map with amount and to_muxed_id. Preserve raw XDR, reject unknown layouts and never use an amount-only match.
- A classic account payment is bounded by signed 64-bit units even though contract accounting uses i128. JSON carries decimal strings.
- An archived key needs restoration. An RPC history gap needs backfill. Neither condition is evidence of nonpayment.
- A transaction hash groups the batch. A receipt requires a unique transfer and allocation pair. A confirmed refund appends history, closes collection and leaves original gross intact.

## Local verification record

The Stellar CLI 30.1.0 [generated interface](paytag-vault.interface.rs) contains 15 entry points from a development WASM build. To repeat that profile on Linux, create the ignored directory alias below in a clean checkout. Cargo writes dev output under debug while this CLI version looks under dev.

```sh
mkdir -p target/wasm32v1-none
ln -s debug target/wasm32v1-none/dev
npm run build:vault -- --profile dev
stellar contract info interface --wasm target/wasm32v1-none/debug/paytag_vault.wasm
```

Use the release profile for deployment evaluation. The development artifact is unmeasured on Testnet. The default release command is `npm run build:vault`.

Seven native tests cover the two equal charges, rollback, the five-line statement, two instalments, refund closure, invalid selections and outflow limits. Nine TypeScript tests include a comparison against five raw events from the isolated ledger. Four Chromium tests exercise the web statement from 320 to 1280 pixels wide. These are component and integration checks. The full acceptance scenarios also require the database, wallet and live RPC evidence.

A read-only call to the public Testnet RPC returned Protocol 30. The USDC decimals simulation returned seven at ledger 6,387,687. Re-run the network check for each deployment epoch.
