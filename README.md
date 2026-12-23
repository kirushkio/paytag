# PayTag Batch

A college can have two $1 fees on the same statement. A parent should be able to pay either or both, and the accounts office needs to know which invoice each transfer belongs to. PayTag gives each invoice a distinct tagged contract address and groups the selected transfers in one Soroban invocation.

**Testnet development only.** The statement shows sample invoices. The USDC setup panel submits a real Testnet Change Trust transaction after Varial approval. Never transfer funds to the example addresses.

## Private Customer checkout

See [Gate 2 setup and recovery](docs/gate2.md) for the server-only Supabase connection, local PostgreSQL option, wallet sign-in, private invoices and printable receipts. The [Gate 1 evidence](docs/gate1.md) records the original two paid invoices.

## Prepare the three Testnet accounts

Copy apps/web/.env.example to apps/web/.env.local and fill in the three public G addresses before starting or building Next.js. The configured addresses appear in the page. Open the site in the browser with Varial installed. Select Test Net and the same account in Varial and PayTag. Choose **Create USDC Trustline**, allow access and verify the single USDC Change Trust operation before signing. Refresh until Horizon confirms the trustline. Repeat for each role. **Show USDC in Varial** optionally adds the token to the wallet display.

## Deploy the Gate 1 Testnet vault

Run `npm run build:vault` before building the preview. The Merchant controls the vault. PayTag checks the release digest in [deployment.ts](packages/stellar/src/deployment.ts) before requesting signatures. Keep the public role addresses stable across builds.

1. Select **Test Net** and the **Merchant** account in Varial. Select **Merchant** in the USDC setup panel.
2. Choose **Upload release WASM** and check the single upload operation. This step is skipped if the exact code already exists.
3. After confirmation choose **Deploy vault**. Review the expected contract ID and **Review vault settings**. Check the single create-contract operation and its constructor before signing. Both transactions cost test XLM only, with a ceiling of 3 XLM per transaction.
4. Wait for **Vault configuration verified**. Record the contract ID and transaction hashes. If confirmation is interrupted, use **Refresh** on the same site to recheck the ledger. The browser retains only transaction references and expiry times.

Verification compares the contract executable and all six `get_config` fields, including the Merchant, Treasury, Circle issuer and USDC contract. The immutable ceiling of five allows measurement of sizes 1–5. Private checkout currently allows two invoices per Testnet payment.

## Try the statement

Use Node 24.22 or newer with npm. From the repository root run

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The [sample register](fixtures/fees.csv) contains five invoices totaling 9.50 USDC. Deselect all, choose Library, then add Laboratory. The total should move from 1.00 to 2.00. Review the two lines and expand them to compare W addresses. The example routes are fixed to make the local tests reproducible.

## Architecture

- [Vault](contracts/paytag-vault/src/lib.rs) pins the Testnet network, USDC issuer and token. The owner manages invoices. An ordinary G account can pay a group, with the original payer and treasury as the only outflow destinations.
- [Shared money rules](packages/domain/src/money.ts) convert decimal strings to seven-place integer units. The [Stellar helpers](packages/stellar/src) handle W addresses, network checks and an operation verifier that reconstructs the exact source-account authorization tree.
- [Web](apps/web/app) is a Next.js statement and review surface. The sample checkout is read-only. Trustline setup, Merchant deployment, registration, sign-in and private checkout use Varial. Five selectable examples do not establish a safe live cap.
- [Implementation notes](docs/implementation.md) cover the trust boundaries, failure modes and release checks. Reconciliation runs on demand. Automated indexing and multi-customer issuance remain future work.

## Run checks

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

Set CHROMIUM_PATH to use a system Chromium. For the contract install Rust via rustup. The project pins Rust 1.96.0 and Soroban SDK 30.1.0. Install [Stellar CLI 30.1.0](https://github.com/stellar/stellar-cli/releases/tag/v30.1.0) on PATH for the WASM build. The CLI finalizes the contract interface after compilation.

```sh
cargo fmt --all --check
cargo test --locked
npm run build:vault
```

The native Soroban tests use an isolated ledger with synthetic balances and mocked authorizations. A payer with only enough for the first fee exercises rollback. The test verifies that a transfer and allocation appear in the failed invocation trace while balances, versions, allocations and successful events remain unchanged.

The fixture in [twins.xdr](fixtures/twins.xdr) contains five base64 contract events exported from this local harness. The TypeScript tests verify the exact emitter, tagged transfers, allocations and batch event. Event IDs are synthetic. To reproduce the file and compare it with the committed data, run

```sh
PAYTAG_EVENTS_PATH="$PWD/fixtures/twins.xdr" cargo test --locked equal_amounts_preserve_routes_and_authorization
git diff --exit-code -- fixtures/twins.xdr
```

This verifier expects a single portal invocation with ordered metadata. A live service must verify transaction success and hash independently, enforce event uniqueness per epoch in storage, and send ambiguous groups to review.

## Read-only network check

```sh
npm run check:network
```

This calls the public Testnet RPC and simulates the USDC decimals getter. It sends no signed transaction. The allowlist is in [network.ts](packages/stellar/src/network.ts). Pause on any network, issuer, protocol or precision mismatch.

For the first live proof, record an isolated deployment and independently verify its configuration. Use a separate funded Testnet payer with a USDC trustline. Inspect source-account authorization, wallet prompts, fees and resource use. Require a successful transaction with two distinct transfer tags, two matching allocations and one batch total before enabling payment. Do not publish any private keys, customer records, link tokens or signed envelopes.
