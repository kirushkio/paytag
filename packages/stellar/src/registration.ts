import { scValToNative, hash, nativeToScVal, rpc, xdr } from "@stellar/stellar-sdk";
import { inspectVault, read, transaction, type Plan } from "./deployment.ts";

const sc = xdr.ScVal;
export const due = "2027-01-15T12:00:00Z";
const fees = [
  ["Library", 100], ["Laboratory", 100], ["Tuition", 500],
  ["Examination", 200], ["Transportation", 50],
] as const;

const recordingFees = [
  ["Art studio", 50], ["Music room", 50], ["Field trip", 200],
  ["Sports", 100], ["Printing", 50],
] as const;

export const recording02Fees = [
  ["Tuition", 200], ["Examination", 75], ["Library", 50],
  ["Laboratory", 50], ["Transportation", 25],
] as const;
export const recording02Due = "2027-04-15T12:00:00Z";
export const sets = [0,1,2,3] as const;
export type InvoiceSet = typeof sets[number];

export function invoices(plan: Plan, recording: InvoiceSet = 0) {
  const namespace = ["Gate1/", "Recording01/", "Recording02/", "Recording03/"][recording];
  const deadline = recording >= 2 ? recording02Due : due;
  const digest = (name: string) => hash(new TextEncoder().encode(namespace + plan.vault.contractId() + "/" + name));
  const group = sc.scvBytes(digest("group"));
  const items = recording >= 2 ? recording02Fees : recording === 1 ? recordingFees : fees;
  return items.map(([name, cents]) => {
    const id = new DataView(Uint8Array.from(digest(name)).buffer).getBigUint64(0);
    const units = BigInt(cents) * 100000n;
    const fields = {
      due: sc.scvU64(BigInt(Date.parse(deadline) / 1000)),
      face: nativeToScVal(units, {type: "i128"}), group, id: sc.scvU64(id), partial: sc.scvBool(false),
    };
    const terms = sc.scvMap(Object.entries(fields).map(([k, val]) =>
      new xdr.ScMapEntry({key: sc.scvSymbol(k), val})));
    return {name, id, units, terms, deadline};
  });
}

type Draft = Pick<ReturnType<typeof invoices>[number],"id"|"units"|"terms"|"deadline">;
export function invoiceStatus(item: Draft, value: xdr.ScVal, now: number) {
  if (value.type === "scvVoid") return "Draft";
  if (value.type !== "scvMap" || !value.value?.some(entry =>
      entry.key.equals(sc.scvSymbol("terms")) && entry.val.equals(item.terms))) {
    throw new Error("Invoice terms mismatch. Registration blocked.");
  }
  const state = scValToNative(value);
  if (state.cancelled) return "Cancelled";
  if (state.gross === item.units) return state.refunded > 0n ? "Refund issued" : "Paid";
  if (state.gross !== 0n || state.refunded !== 0n || state.version !== 1 || state.cancelled !== false) {
    throw new Error("Unexpected invoice state. Refresh to check the ledger.");
  }
  return now >= Date.parse(item.deadline) ? "Expired" : "Open";
}

export async function readInvoiceSet(server: rpc.Server, plan: Plan, recording: InvoiceSet) {
  const now = Date.now();
  const rows = await Promise.all(invoices(plan, recording).map(async item => {
    const value = await read(server, plan, plan.vault.call("get_invoice", sc.scvU64(item.id)));
    return {...item, status: invoiceStatus(item, value, now)};
  }));
  const drafts = rows.filter(row=>row.status === "Draft").length;
  if (drafts && drafts !== rows.length) throw new Error("Partial registration detected. Check the ledger.");
  const paid = rows.filter(row=>row.status === "Paid" || row.status === "Refund issued");
  const collected = paid.reduce((sum,row)=>sum+row.units,0n);
  return {stage: drafts ? "register" as const : "verified" as const, rows, collected,
    settled: paid.length === rows.length};
}

export async function inspectInvoices(server: rpc.Server, plan: Plan, recording: InvoiceSet = 0) {
  const stage = await inspectVault(server, plan);
  if (stage !== "verified") return {stage, rows: [], collected: 0n, settled:false};
  const previous = await Promise.all(sets.slice(0,recording).map(set=>readInvoiceSet(server,plan,set)));
  if (!previous.every(set=>set.settled)) throw new Error("Verify all previous paid invoices before recording.");
  const current = await readInvoiceSet(server,plan,recording);
  return {...current, collected:previous.reduce((sum,set)=>sum+set.collected,current.collected)};
}

export async function nextStage(server: rpc.Server, plan: Plan, recording: InvoiceSet = 0) {
  return (await inspectInvoices(server, plan, recording)).stage;
}

export async function prepareRegistration(server: rpc.Server, plan: Plan, recording: InvoiceSet = 0) {
  if (await nextStage(server, plan, recording) !== "register") throw new Error("Refresh to check registration.");
  return prepareDrafts(server,plan,invoices(plan,recording));
}

export async function prepareDrafts(server:rpc.Server,plan:Plan,items:Draft[]) {
  if (!items.length || items.length>5 || new Set(items.map(item=>item.id)).size!==items.length)
    throw new Error("Choose one to five unique drafts.");
  const args = [sc.scvVec(items.map(item => item.terms))];
  const op = plan.vault.call("register_many", ...args);
  const tx = transaction(await server.getAccount(plan.merchant), op);
  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || rpc.Api.isSimulationRestore(sim) ||
      !sim.result?.retval.equals(sc.scvU32(items.length))) throw new Error("Registration simulation failed.");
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
