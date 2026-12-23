import {
  Account, Asset, BASE_FEE, Keypair, Operation, StrKey, Transaction, TransactionBuilder,
} from "@stellar/stellar-sdk/base";
import { TESTNET, checkNetwork } from "../../../packages/stellar/src/network";

const horizon = "https://horizon-testnet.stellar.org";
const usdc = new Asset("USDC", TESTNET.issuer);
const networkPassphrase = TESTNET.passphrase;
const lifetime = 180;

type Balance = {
  asset_code?: string;
  asset_issuer?: string;
  is_authorized?: boolean;
  balance: string;
};

type AccountResponse = {
  account_id: string;
  sequence: string;
  balances: Balance[];
};

export function validAccount(address: string) {
  return StrKey.isValidEd25519PublicKey(address) && address !== TESTNET.issuer;
}

async function read<T>(path: string): Promise<T> {
  const response = await fetch(horizon + path, {
    cache: "no-store", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Horizon could not load the Testnet account. Refresh to retry.");
  return response.json();
}

export async function loadAccount(address: string) {
  if (!validAccount(address)) throw new Error("Configure a valid public Testnet account.");
  const account = await read<AccountResponse>("/accounts/" + address);
  if (account.account_id !== address) throw new Error("Unexpected Horizon account.");
  const trust = account.balances.find(row =>
    row.asset_code === "USDC" && row.asset_issuer === TESTNET.issuer);
  return { sequence: account.sequence, trust };
}

export async function checkWallet(address: string, connect: boolean) {
  const wallet = await import("@stellar/varial-sdk");
  if (connect) {
    const connection = await wallet.isConnected();
    if (!connection.isConnected) {
      throw new Error("Open this page in a browser tab with the Varial extension enabled.");
    }
    const access = await wallet.requestAccess();
    if (access.error || !access.address) throw new Error("Unlock Varial and approve access to this site.");
    if (access.address !== address) throw new Error("Switch Varial to the selected account and retry.");
  }
  const network = await wallet.getNetwork();
  if (network.error || network.networkPassphrase !== networkPassphrase) {
    throw new Error("Choose Test Net in Varial and retry.");
  }
  const active = await wallet.getAddress();
  if (active.error || active.address !== address) {
    throw new Error("Switch Varial to the selected account and retry.");
  }
  return wallet;
}

export async function showToken(address: string) {
  const wallet = await checkWallet(address, true);
  const result = await wallet.addToken({contractId: TESTNET.token, networkPassphrase});
  if (result.error || result.contractId !== TESTNET.token) {
    throw new Error("Varial did not confirm adding USDC to the token list.");
  }
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

export function buildTrustline(address: string, sequence: string) {
  if (!validAccount(address)) throw new Error("Invalid Testnet account.");
  return new TransactionBuilder(new Account(address, sequence), {
    fee: BASE_FEE, networkPassphrase,
  }).addOperation(Operation.changeTrust({asset: usdc})).setTimeout(lifetime).build();
}

export function verifySigned(original: Transaction, signedXdr: string) {
  const signed = new Transaction(signedXdr, networkPassphrase);
  const hash = original.hash();
  if (hex(hash) !== hex(signed.hash()) || signed.signatures.length !== 1 ||
      !Keypair.fromPublicKey(original.source).verify(hash, signed.signatures[0].signature) ||
      Number(original.timeBounds?.maxTime) <= Date.now() / 1000) {
    throw new Error("The transaction changed, expired or has an invalid signature.");
  }
  return hex(hash);
}

export function pendingKey(address: string) {
  return "paytag:testnet:changeTrust:" + address;
}

// Recheck the original submission after a timeout or refresh before offering another signature.
export async function status(address: string) {
  const { trust } = await loadAccount(address);
  const key = pendingKey(address);
  const pending = localStorage.getItem(key);
  if (trust || !pending) {
    if (trust) localStorage.removeItem(key);
    return { trust };
  }
  const { hash, until } = JSON.parse(pending);
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error("Invalid pending transaction reference.");
  const result = await fetch(horizon + "/transactions/" + hash, {
    cache: "no-store", signal: AbortSignal.timeout(15000),
  });
  if (result.ok) {
    const tx = await result.json();
    if (tx.hash === hash && tx.successful === false) {
      localStorage.removeItem(key);
      return { trust, failed: true };
    }
  } else if (result.status === 404) {
    const latest = await read<{_embedded: {records: {closed_at: string}[]}}>("/ledgers?order=desc&limit=1");
    if (Date.parse(latest._embedded.records[0].closed_at) > until * 1000) {
      const fresh = await loadAccount(address);
      localStorage.removeItem(key);
      return { trust: fresh.trust, failed: !fresh.trust };
    }
  }
  return { trust, pending: hash as string };
}

export async function createTrustline(address: string, report: (message: string) => void) {
  const state = await status(address);
  if (state.trust || state.pending) return;
  const network = await read<{network_passphrase: string; current_protocol_version: number}>("/");
  checkNetwork(network.network_passphrase, network.current_protocol_version, TESTNET.decimals);
  report("Allow PayTag to connect in Varial.");
  const wallet = await checkWallet(address, true);
  const account = await loadAccount(address);
  if (account.trust) return;
  const tx = buildTrustline(address, account.sequence);
  report("Review one USDC Change Trust operation in Varial.");
  const result = await wallet.signTransaction(tx.toXdr(), { address, networkPassphrase });
  if (result.error || !result.signedTxXdr) throw new Error("Signing cancelled or declined by Varial.");
  if (result.signerAddress && result.signerAddress !== address) throw new Error("Unexpected Varial signer.");
  const hash = verifySigned(tx, result.signedTxXdr);
  await checkWallet(address, false);
  const key = pendingKey(address);
  if (localStorage.getItem(key)) return;
  localStorage.setItem(key, JSON.stringify({hash, until: tx.timeBounds!.maxTime}));
  report("Checking confirmation on Stellar Testnet…");
  const response = await fetch(horizon + "/transactions", {
    method: "POST",
    body: new URLSearchParams({tx: result.signedTxXdr}),
    signal: AbortSignal.timeout(30000),
  });
  const receipt = await response.json();
  if (response.status === 400 && receipt.extras?.result_codes?.transaction) {
    localStorage.removeItem(key);
    const codes = receipt.extras.result_codes;
    throw new Error("Horizon declined the trustline request (" + (codes.operations?.join(", ") || codes.transaction) + ").");
  }
  if (!response.ok || receipt.hash !== hash || !receipt.successful) {
    throw new Error("Submission outcome unknown. Refresh to check the original transaction.");
  }
}
