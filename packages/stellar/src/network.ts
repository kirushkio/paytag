import { Asset, Networks } from "@stellar/stellar-sdk";

export const TESTNET = Object.freeze({
  passphrase: Networks.TESTNET,
  rpc: "https://soroban-testnet.stellar.org",
  issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  token: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  decimals: 7,
});

export function checkNetwork(passphrase: string, protocol: number, decimals: number) {
  if (passphrase !== TESTNET.passphrase || protocol !== 30 || decimals !== TESTNET.decimals ||
      new Asset("USDC", TESTNET.issuer).contractId(passphrase) !== TESTNET.token) {
    throw new Error("UNVERIFIED_NETWORK");
  }
}
