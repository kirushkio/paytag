import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { formatAmount, parseAmount, totalPayment, MAX_PAYMENT } from "../packages/domain/src/money.ts";
import { checkNetwork, TESTNET } from "../packages/stellar/src/network.ts";
import { encodeRoute, decodeRoute, newRoute } from "../packages/stellar/src/routes.ts";

test("T06 exact seven-decimal amounts and G-account limits", () => {
  assert.equal(formatAmount(0n), "0.00");
  assert.equal(parseAmount("0.0000001"), 1n);
  assert.equal(parseAmount("1.0000001"), 10000001n);
  assert.equal(parseAmount(formatAmount(MAX_PAYMENT)), MAX_PAYMENT);
  for (const bad of ["0", "0.00", "1e3", " 1", "1.", "+1", "0.00000001", "1,2",
    ".5", "01", "1\n", "-1", "922337203685.4775808"]) {
    assert.throws(() => parseAmount(bad));
  }
  assert.throws(() => totalPayment([MAX_PAYMENT, 1n]));
  const fixture = readFileSync("fixtures/fees.csv", "utf8").trim().split("\n").slice(1);
  const amounts = fixture.map(row => parseAmount(row.split(",")[4]!));
  assert.equal(totalPayment(amounts), 95000000n);
  assert.equal(formatAmount(totalPayment(amounts.slice(2, 4))), "2.00");
});

test("T07/T08 W routes round-trip in XDR including the u64 maximum", () => {
  const vault = "CACQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQLC2U";
  const vectors = [
    ["1", "WACQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKAAAAAAAAAAAAFI2C"],
    ["18446744073709551615", "WACQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQL7777777777776IRO"],
  ] as const;
  for (const [route, w] of vectors) {
    assert.equal(encodeRoute(vault, route), w);
    assert.equal(decodeRoute(vault, w), route);
    assert.throws(() => decodeRoute(vault, w.slice(0, -1) + "A"));
    assert.throws(() => decodeRoute(TESTNET.token, w));
  }
  for (const bad of ["0", "01", "-1", "18446744073709551616"]) {
    assert.throws(() => encodeRoute(vault, bad));
  }
  const route = newRoute(new Set());
  assert.equal(decodeRoute(vault, encodeRoute(vault, route)), route);
});

test("T17 reject other networks, unreviewed protocols and decimal scales", () => {
  checkNetwork(TESTNET.passphrase, 30, 7);
  assert.throws(() => checkNetwork("public", 30, 7));
  assert.throws(() => checkNetwork(TESTNET.passphrase, 29, 7));
  assert.throws(() => checkNetwork(TESTNET.passphrase, 30, 6));
});
