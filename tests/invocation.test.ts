import assert from "node:assert/strict";
import { test } from "node:test";
import { Address, StrKey, xdr } from "@stellar/stellar-sdk";
import { assertPaymentOperation, batchOperation } from "../packages/stellar/src/invocation.ts";
import { decodeRoute } from "../packages/stellar/src/routes.ts";
import { TESTNET } from "../packages/stellar/src/network.ts";

const call = {
  vault: StrKey.encodeContract(Buffer.alloc(32, 5)),
  payer: StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 4)),
  intentHex: "07".repeat(32), until: 200n,
  lines: ["1", "18446744073709551615"].map(route => ({route, units: 10000000n, versionBefore: 1})),
};

test("one pay_batch root with two exact source-authorized W transfer children", () => {
  const op = xdr.Operation.fromXdr(batchOperation(call, "review").toXdr());
  assertPaymentOperation(call, [op]);
  assert.equal(op.sourceAccount, null);
  assert.equal(op.body.type, "invokeHostFunction");
  const {auth} = op.body.invokeHostFunctionOp;
  assert.equal(auth.length, 1);
  assert.equal(auth[0]!.credentials.type, "sorobanCredentialsSourceAccount");
  const root = auth[0]!.rootInvocation;
  assert.equal(root.function.type, "sorobanAuthorizedFunctionTypeContractFn");
  assert.equal(root.function.contractFn.functionName.toString(), "pay_batch");
  assert.equal(root.subInvocations.length, 2);
  for (const [index, child] of root.subInvocations.entries()) {
    assert.equal(child.function.type, "sorobanAuthorizedFunctionTypeContractFn");
    const fn = child.function.contractFn;
    assert.equal(Address.fromScAddress(fn.contractAddress).toString(), TESTNET.token);
    assert.equal(fn.functionName.toString(), "transfer");
    const address = Address.fromScVal(fn.args[1]!).toString();
    assert.equal(decodeRoute(call.vault, address), call.lines[index]!.route);
    assert.equal(child.subInvocations.length, 0);
  }
  root.subInvocations.pop();
  assert.throws(() => assertPaymentOperation(call, [op]));
});

test("T32 reject altered operations before any wallet request", () => {
  const op = batchOperation(call, "review");
  assert.throws(() => assertPaymentOperation(call, [op, op]));
  assert.throws(() => assertPaymentOperation(call, [batchOperation(call, "simulate")]));
  for (const patch of [
    {until: 201n}, {intentHex: "01".repeat(32)}, {lines: [call.lines[0]!]},
    {vault: StrKey.encodeContract(Buffer.alloc(32, 6))},
    {payer: StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 6))},
    {lines: call.lines.map(line => ({...line, units: 10000001n}))},
  ]) {
    assert.throws(() => assertPaymentOperation({...call, ...patch}, [op]));
  }
  assert.throws(() => batchOperation({...call, lines: [...call.lines, ...call.lines]}, "review"));
});
