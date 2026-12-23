import { Address, nativeToScVal, StrKey, xdr } from "@stellar/stellar-sdk";
import { MAX_PAYMENT, totalPayment } from "../../domain/src/money.ts";
import { TESTNET } from "./network.ts";
import { encodeRoute } from "./routes.ts";

export interface ExpectedBatch {
  vault: string;
  payer: string;
  intentHex: string;
  lines: readonly {
    route: string;
    units: bigint;
    versionBefore: number;
    grossBefore: bigint;
  }[];
}

export interface LedgerEvent {
  id: string;
  contractEventXdr: string;
}

export interface EventPair {
  route: string;
  units: string;
  transferEvent: string;
  allocationEvent: string;
}

function map(fields: Record<string, xdr.ScVal>) {
  const entries = Object.entries(fields).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  return xdr.ScVal.scvMap(entries.map(([key, val]) =>
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val })));
}

function mismatch(): never {
  throw new Error("EVIDENCE_MISMATCH");
}

/**
 * Verify one portal batch against a complete ordered list of contract events.
 * The caller must obtain status and metadata independently, match the hash,
 * establish ledger continuity and reserve each event ID before posting.
 */
export function verifyBatchEvents(
  expected: ExpectedBatch,
  status: string,
  events: readonly LedgerEvent[],
): EventPair[] {
  const { vault, payer, intentHex, lines } = expected;
  if (status !== "SUCCESS" || !StrKey.isValidContract(vault) || vault === TESTNET.token ||
      !StrKey.isValidEd25519PublicKey(payer) || payer === TESTNET.issuer ||
      !/^[a-f0-9]{64}$/.test(intentHex) || /^0+$/.test(intentHex) ||
      lines.length < 1 || lines.length > 5 || events.length !== lines.length * 2 + 1 ||
      new Set(lines.map(line => line.route)).size !== lines.length ||
      new Set(events.map(event => event.id)).size !== events.length) mismatch();

  // Compare canonical XDR so that unknown map keys, numeric types or schemas fail closed.
  function match(index: number, emitter: string, topics: xdr.ScVal[], data: xdr.ScVal): string {
    const event = events[index];
    if (!event?.id) mismatch();
    const decoded = xdr.ContractEvent.fromXdr(event.contractEventXdr, "base64");
    const body = new xdr.ContractEventV0({ topics, data });
    if (decoded.type.name !== "contract" || !decoded.contractId ||
        StrKey.encodeContract(decoded.contractId.value) !== emitter ||
        !decoded.body.v0.equals(body)) mismatch();
    return event.id;
  }

  const sc = xdr.ScVal;
  const from = Address.fromString(payer).toScVal();
  const to = Address.fromString(vault).toScVal();
  const schema = sc.scvU32(1);
  const intent = sc.scvBytes(Uint8Array.from(intentHex.match(/../g)!, octet => parseInt(octet, 16)));
  const i128 = (value: bigint) => nativeToScVal(value, { type: "i128" });
  const total = totalPayment(lines.map(line => line.units));

  const pairs = lines.map(({route, units, grossBefore, versionBefore}, index) => {
    encodeRoute(vault, route);
    if (grossBefore < 0n || grossBefore + units > MAX_PAYMENT ||
        !Number.isInteger(versionBefore) || versionBefore <= 0 || versionBefore >= 0xffffffff) mismatch();
    const id = sc.scvU64(BigInt(route));
    const transferEvent = match(2 * index, TESTNET.token, [
      sc.scvSymbol("transfer"), from, to, sc.scvString("USDC:" + TESTNET.issuer),
    ], map({ amount: i128(units), to_muxed_id: id }));
    const allocationEvent = match(2 * index + 1, vault, [
      sc.scvSymbol("allocated"), schema, intent, id,
    ], map({
      gross_after: i128(grossBefore + units), payer: from, units: i128(units),
      version: sc.scvU32(versionBefore + 1),
    }));
    return {route, units: units.toString(), transferEvent, allocationEvent};
  });
  match(events.length - 1, vault, [sc.scvSymbol("batch_paid"), schema, intent],
    map({ count: sc.scvU32(lines.length), payer: from, total: i128(total) }));
  return pairs;
}
