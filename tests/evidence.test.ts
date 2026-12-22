import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { StrKey, xdr } from "@stellar/stellar-sdk";
import { verifyBatchEvents, type ExpectedBatch } from "../packages/stellar/src/evidence.ts";

const expected: ExpectedBatch = {
  vault: StrKey.encodeContract(Buffer.alloc(32, 5)),
  payer: StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 4)),
  intentHex: "07".repeat(32),
  lines: ["1", "18446744073709551615"].map(route => ({
    route, versionBefore: 1, grossBefore: 0n, units: 10000000n,
  })),
};

// Exported by equal_amounts_preserve_routes_and_authorization on the native Soroban host.
// The synthetic event identifiers only model the ordering inside this test invocation.
const events = readFileSync("fixtures/twins.xdr", "utf8").trim().split("\n")
  .map((contractEventXdr, i) => ({ id: "fixture-" + i, contractEventXdr }));

test("match both native SAC tags to distinct vault allocations", () => {
  assert.deepEqual(verifyBatchEvents(expected, "SUCCESS", events), [
    {route: "1", units: "10000000", transferEvent: "fixture-0", allocationEvent: "fixture-1"},
    {route: "18446744073709551615", units: "10000000", transferEvent: "fixture-2", allocationEvent: "fixture-3"},
  ]);
});

test("incomplete, duplicate, reordered or unsuccessful evidence cannot credit either fee", () => {
  for (const status of ["PENDING", "NOT_FOUND", "FAILED"]) {
    assert.throws(() => verifyBatchEvents(expected, status, events));
  }
  for (const wrong of [
    events.slice(0, 2), events.slice(1), [...events, events[0]!],
    events.map((event, i) => i === 2 ? events[0]! : event),
    events.map((event, i) => i === 2 ? {...event, contractEventXdr: events[0]!.contractEventXdr} : event),
    [events[2]!, events[1]!, events[0]!, ...events.slice(3)],
  ]) {
    assert.throws(() => verifyBatchEvents(expected, "SUCCESS", wrong));
  }
});

test("reject changes to emitter, payer, intent, version, gross or amount", () => {
  for (const changes of [
    {vault: StrKey.encodeContract(Buffer.alloc(32, 6))},
    {payer: StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 6))},
    {intentHex: "08".repeat(32)},
    ...[{versionBefore: 2}, {grossBefore: 1n}, {units: 1n}].map(patch =>
      ({lines: expected.lines.map(line => ({...line, ...patch}))})),
  ]) {
    assert.throws(() => verifyBatchEvents({...expected, ...changes}, "SUCCESS", events));
  }
});

test("unknown event schema fails closed", () => {
  const changed = events.map(event => ({...event}));
  const event = xdr.ContractEvent.fromXdr(changed[1]!.contractEventXdr, "base64");
  event.body.v0.topics[1] = xdr.ScVal.scvU32(2);
  changed[1]!.contractEventXdr = event.toXdr("base64");
  assert.throws(() => verifyBatchEvents(expected, "SUCCESS", changed));
});
