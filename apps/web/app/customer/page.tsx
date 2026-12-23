import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import Statement from "../statement";

export const metadata = {title:"Live Wallet App · PayTag Batch", description:"Private Testnet statement and merchant access with Varial."};

export default function Page() {
  const wallets = {
    Customer: process.env.TESTNET_CUSTOMER ?? "",
    Merchant: process.env.TESTNET_MERCHANT ?? "",
    Treasury: process.env.TESTNET_TREASURY ?? "",
  };
  const path = resolve(process.cwd(), "../../target/wasm32v1-none/release/paytag_vault.wasm");
  const release = wallets.Merchant && existsSync(path) ? readFileSync(path, "base64") : "";
  return <Statement wallets={wallets} release={release} />;
}
