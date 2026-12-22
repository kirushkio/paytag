import { Address, encodeMuxedContractAddress, extractBaseAddress, StrKey } from "@stellar/stellar-sdk";

export function decodeRoute(vault: string, address: string): string {
  if (!StrKey.isValidMuxedContract(address) || extractBaseAddress(address) !== vault) {
    throw new Error("WRONG_VAULT");
  }
  const decoded = Address.fromString(address).toScAddress();
  if (decoded.type !== "scAddressTypeMuxedContract" || decoded.muxedContract.id === 0n) {
    throw new Error("INVALID_ROUTE");
  }
  return decoded.muxedContract.id.toString();
}

export function encodeRoute(vault: string, route: string): string {
  if (typeof route !== "string" || !/^[1-9][0-9]{0,19}$/.test(route) ||
      BigInt(route) >= 1n << 64n || !StrKey.isValidContract(vault)) {
    throw new Error("INVALID_ROUTE");
  }
  const address = encodeMuxedContractAddress(vault, route);
  if (decodeRoute(vault, address) !== route) throw new Error("ROUTE_MISMATCH");
  return address;
}

/** Reserve in the database with a unique constraint before publication. */
export function newRoute(reserved: ReadonlySet<string>): string {
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    const route = new DataView(bytes.buffer).getBigUint64(0).toString();
    if (route !== "0" && !reserved.has(route)) return route;
  }
}
