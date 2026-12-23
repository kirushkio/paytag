import { hash, nativeToScVal, rpc, xdr } from "@stellar/stellar-sdk";
import { inspectVault, read, transaction, type Plan } from "./deployment.ts";

const sc = xdr.ScVal;
export const due = "2027-01-15T12:00:00Z";
const fees = [
  ["Library", 100], ["Laboratory", 100], ["Tuition", 500],
  ["Examination", 200], ["Transportation", 50],
] as const;

export function invoices(plan: Plan) {
  const digest = (name: string) => hash(new TextEncoder().encode("Gate1/" + plan.vault.contractId() + "/" + name));
  const group = sc.scvBytes(digest("group"));
  return fees.map(([name, cents]) => {
    const id = new DataView(Uint8Array.from(digest(name)).buffer).getBigUint64(0);
    const units = BigInt(cents) * 100000n;
    const fields = {
      due: sc.scvU64(BigInt(Date.parse(due) / 1000)),
      face: nativeToScVal(units, {type: "i128"}), group, id: sc.scvU64(id), partial: sc.scvBool(false),
    };
    const terms = sc.scvMap(Object.entries(fields).map(([k, val]) =>
      new xdr.ScMapEntry({key: sc.scvSymbol(k), val})));
    return {name, id, units, terms};
  });
}

export async function nextStage(server: rpc.Server, plan: Plan) {
  const stage = await inspectVault(server, plan);
  if (stage !== "verified") return stage;
  const present = await Promise.all(invoices(plan).map(async ({id, terms}) => {
    const value = await read(server, plan, plan.vault.call("get_invoice", sc.scvU64(id)));
    if (value.type === "scvVoid") return false;
    if (value.type !== "scvMap" || !value.value?.some(entry =>
      entry.key.equals(sc.scvSymbol("terms")) && entry.val.equals(terms))) {
      throw new Error("Invoice terms mismatch. Registration blocked.");
    }
    return true;
  }));
  if (present.every(Boolean)) return "verified" as const;
  if (present.some(Boolean)) throw new Error("Partial registration detected. Check the ledger.");
  return "register" as const;
}

export async function prepareRegistration(server: rpc.Server, plan: Plan) {
  if (await nextStage(server, plan) !== "register") throw new Error("Refresh to check registration.");
  const args = [sc.scvVec(invoices(plan).map(item => item.terms))];
  const op = plan.vault.call("register_many", ...args);
  const tx = transaction(await server.getAccount(plan.merchant), op);
  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || rpc.Api.isSimulationRestore(sim) ||
      !sim.result?.retval.equals(sc.scvU32(5))) throw new Error("Registration simulation failed.");
  const expected = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({contractAddress: plan.vault.address().toScAddress(), functionName: "register_many", args})),
      subInvocations: [],
    }),
  });
  if (sim.result.auth.length !== 1 || !expected.equals(sim.result.auth[0]!)) {
    throw new Error("Unexpected registration authorization.");
  }
  const prepared = rpc.assembleTransaction(tx, sim).build();
  if (BigInt(prepared.fee) > 30000000n) throw new Error("Registration fee exceeds 3 test XLM.");
  return prepared;
}
