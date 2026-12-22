import { Address, StrKey, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { totalPayment } from "../../domain/src/money.ts";
import { TESTNET } from "./network.ts";
import { encodeRoute } from "./routes.ts";

export interface PaymentCall {
  vault: string;
  payer: string;
  intentHex: string;
  until: bigint;
  lines: readonly { route: string; units: bigint; versionBefore: number }[];
}

function invoke(contract: string, method: string, args: xdr.ScVal[]) {
  return new xdr.InvokeContractArgs({
    contractAddress: Address.fromString(contract).toScAddress(),
    functionName: method, args,
  });
}

function authorization(call: xdr.InvokeContractArgs, children: xdr.SorobanAuthorizedInvocation[] = []) {
  return new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(call),
    subInvocations: children,
  });
}

/** Construct exactly one host invocation. Only the initial simulation omits auth. */
export function batchOperation(call: PaymentCall, mode: "simulate" | "review") {
  const {vault, payer, intentHex, until, lines} = call;
  if (!StrKey.isValidContract(vault) || vault === TESTNET.token ||
      !StrKey.isValidEd25519PublicKey(payer) || payer === TESTNET.issuer ||
      !/^[0-9a-f]{64}$/.test(intentHex) || /^0+$/.test(intentHex) ||
      until <= 0n || until >= (1n << 64n) || lines.length > 5 ||
      new Set(lines.map(line => line.route)).size !== lines.length) {
    throw new Error("INVALID_BATCH");
  }
  totalPayment(lines.map(line => line.units));
  const sc = xdr.ScVal;
  const source = Address.fromString(payer).toScVal();
  const children: xdr.SorobanAuthorizedInvocation[] = [];
  const argumentsByLine = lines.map(({route, units, versionBefore}) => {
    if (!Number.isInteger(versionBefore) || versionBefore < 1 || versionBefore >= 0xffffffff) {
      throw new Error("INVALID_VERSION");
    }
    const w = encodeRoute(vault, route);
    const amount = nativeToScVal(units, {type: "i128"});
    children.push(authorization(invoke(TESTNET.token, "transfer", [
      source, Address.fromString(w).toScVal(), amount,
    ])));
    return sc.scvMap([
      new xdr.ScMapEntry({key: sc.scvSymbol("units"), val: amount}),
      new xdr.ScMapEntry({key: sc.scvSymbol("version"), val: sc.scvU32(versionBefore)}),
      new xdr.ScMapEntry({key: sc.scvSymbol("w"), val: sc.scvString(w)}),
    ]);
  });
  const intent = Uint8Array.from(intentHex.match(/../g)!, octet => parseInt(octet, 16));
  const root = invoke(vault, "pay_batch", [source, sc.scvBytes(intent), sc.scvU64(until), sc.scvVec(argumentsByLine)]);
  const auth = mode === "simulate" ? [] : [new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: authorization(root, children),
  })];
  return new xdr.Operation({
    sourceAccount: null,
    body: xdr.OperationBody.invokeHostFunction(new xdr.InvokeHostFunctionOp({
      hostFunction: xdr.HostFunction.hostFunctionTypeInvokeContract(root), auth,
    })),
  });
}

/** Operation-level guard. Envelope fields and signatures still require separate checks. */
export function assertPaymentOperation(call: PaymentCall, operations: readonly xdr.Operation[]) {
  const expected = batchOperation(call, "review");
  if (operations.length !== 1 || !expected.equals(operations[0]!)) {
    throw new Error("UNEXPECTED_INVOCATION");
  }
}
