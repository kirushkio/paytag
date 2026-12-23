import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseAmount } from "../../../../packages/domain/src/money";
import { encodeRoute } from "../../../../packages/stellar/src/routes";
import Statement from "../statement";

// These public fixture routes are reserved for the isolated Soroban test ledger.
const vault = "CACQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQLC2U";
const routes = ["10", "11", "1", "18446744073709551615", "12"];

export default function Page() {
  const fixture = readFileSync(resolve(process.cwd(), "../../fixtures/fees.csv"), "utf8");
  const invoices = fixture.trim().split(/\r?\n/).slice(1).map((row, index) => {
    const [ref, , , label, amount, due] = row.split(",");
    const route = routes[index];
    return { ref, label, units: parseAmount(amount).toString(), due, route, w: encodeRoute(vault, route) };
  });
  const wallets = {
    Customer: process.env.TESTNET_CUSTOMER ?? "",
    Merchant: process.env.TESTNET_MERCHANT ?? "",
    Treasury: process.env.TESTNET_TREASURY ?? "",
  };
  const path = resolve(process.cwd(), "../../target/wasm32v1-none/release/paytag_vault.wasm");
  const release = wallets.Merchant && existsSync(path) ? readFileSync(path, "base64") : "";
  return <Statement invoices={invoices} wallets={wallets} release={release} />;
}
