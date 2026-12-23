# Gate 1 Testnet evidence

- Vault `CAXGUYMOAYK6BV3KDXP2Y4J2DQ5JAXZMHBS5Z4JTTB2PPMWOCG6RGZEX`
- Deployment `d1432acded72e653999acc5124d860c8782b0bdd89e39db9092beeea7b8e512c` succeeded at ledger 6395435.
- Registration `9ea8a36d689e7da90ab2e7e7d2af1a6f709171153225a953e8d94316e92e5bf7` succeeded at ledger 6395497. The return value and event count were both 5.

## Unsigned Testnet simulations

[Three rounds](gate1-measurements.jsonl) at ledgers 6395508–6395511 passed the operation, source authorization and total checks. The first two invoices are Library and Laboratory. Additional sizes add Tuition, Examination and Transportation in order. To reproduce before payment, run the following with the public roles configured and release built.

```sh
node --env-file=apps/web/.env.local --use-env-proxy --use-system-ca scripts/measure-gate1.ts
```

| Lines | Unsigned bytes | Instructions | Write bytes | Contract event bytes | Fee bid in test XLM |
|---:|---:|---:|---:|---:|---:|
| 1 | 1708 | 1592765 | 1912 | 860 | 0.0242855 |
| 2 | 2460 | 2152364 | 2732 | 1468 | 0.0303542 |
| 3 | 3212 | 2724528 | 3552 | 2076 | 0.0364234 |
| 4 | 3964 | 3294922 | 4372 | 2684 | 0.0425085 |
| 5 | 4716 | 3916940 | 5192 | 3292 | 0.0485954 |

The five-line simulation used 17 of 400 footprint entries, 14 of 200 write entries and 272 of 200000 disk read bytes. Network ceilings were 400 million instructions, 132096 transaction bytes, 132096 write bytes and 16384 contract event bytes. RPC did not report actual memory use. Fees can change. These results do not demonstrate repeated live confirmation. The original Gate 1 approval covered only two lines. Private checkout now accepts one to five open invoices with a maximum fee of 0.10 test XLM. The sample checkout remains separate.

## Approval scope

The Customer button requests one signature for one pay_batch operation. Each transfer uses 10000000 units. The simulated routes are as follows.

| Fee | Route | Tagged address |
|---|---|---|
| Library | 14465872984186977060 | WAXGUYMOAYK6BV3KDXP2Y4J2DQ5JAXZMHBS5Z4JTTB2PPMWOCG6RHSGBDLK6YYT3EQCD2 |
| Laboratory | 18222267106187372418 | WAXGUYMOAYK6BV3KDXP2Y4J2DQ5JAXZMHBS5Z4JTTB2PPMWOCG6RH7HCP5RSVFLHQKXFY |

The preview checks the two transfer events, two allocations and one batch total both during simulation and after successful submission. A pending hash locks the button while confirmation is unresolved. Actual wallet prompt count requires observation in Varial.

## Confirmed payment

[Payment on Horizon](https://horizon-testnet.stellar.org/transactions/9cfa9ea34f6cc6b756dae0520088fd1df92e36911f4995b80cdeaf92bd05e24d) succeeded at ledger 6395564, transaction position 11. One pay_batch invocation and one envelope signature. The wallet operator reported one signing prompt. Horizon charged 0.0263127 test XLM.

| Fee | Transfer event | Allocation event | USDC |
|---|---|---|---:|
| Library | 0027468738219520000-0000000000 | 0027468738219520000-0000000001 | 1.00 |
| Laboratory | 0027468738219520000-0000000002 | 0027468738219520000-0000000003 | 1.00 |

Batch event 0027468738219520000-0000000004 recorded two lines and 20000000 units (2.00 USDC). Both allocations had 1.00 available, zero withdrawn and zero refunded when checked. Managed holdings and vault balance both read 2.00 USDC. Horizon reported 18.00 USDC for Customer.

Recheck during RPC retention using the original public role settings and release artifact.

```sh
node --env-file=apps/web/.env.local --use-env-proxy --use-system-ca scripts/verify-gate1.ts
```

## Settlement of the remaining original fees

[Horizon transaction](https://horizon-testnet.stellar.org/transactions/125ddbdd0ca1aac057457f341c992dd7fc77f8ebd2d77ab4748129411fdfd6e7) succeeded at ledger 6400645 on 2026-12-23 at 11:54:43 UTC. One Customer signature verified over one Testnet transaction containing one pay_batch. The actual prompt count was not recorded. Horizon charged 257760 stroops (0.0257760 XLM) against a maximum of 297716 stroops.

RPC returned seven matching events. Each event ID starts with `0027490560948400128-` followed by the ten-digit suffix below.

| Fee | Tag | USDC | Transfer | Allocation |
|---|---|---:|---|---|
| Tuition | 4262205668486519744 | 5.00 | 0000000000 | 0000000001 |
| Examination | 6897776364166304945 | 2.00 | 0000000002 | 0000000003 |
| Transportation | 1695017776983241962 | 0.50 | 0000000004 | 0000000005 |

The batch event ended in 0000000006 and totaled 75000000 units. The Customer held 10.50 USDC with zero selling liabilities. Both get_managed_held and get_vault_balance returned 95000000 units (9.50 USDC). All original invoices were paid. No outflows were needed.
