import {hash, nativeToScVal, xdr} from "@stellar/stellar-sdk";
import {formatAmount,parseAmount,totalPayment} from "../../domain/src/money.ts";
import {encodeRoute} from "./routes.ts";

export type DraftInput = {label:string; amount:string; date:string; route:string};

// No names on the ledger. The signed group commits to all labels, dates, amounts
// and random route IDs so the private manifest cannot be swapped after signing.
export function customInvoices(vault:string, input:DraftInput[], now?:number) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 5)
    throw new Error("Register one to five invoices.");
  const rows = input.map(({label,amount,date,route})=>{
    if (typeof label!=="string" || !label.trim() || label.trim().length>64 || /[\p{Cc}\p{Cf}]/u.test(label))
      throw new Error("Enter an invoice name of 1–64 characters.");
    let units:bigint;
    try { units=parseAmount(amount); }
    catch { throw new Error("Enter a positive USDC amount with up to seven decimals."); }
    const deadline=date+"T23:59:59.000Z";
    const dateMs=Date.parse(deadline);
    if (typeof date!=="string" || !/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(dateMs) ||
        new Date(dateMs).toISOString()!==deadline || dateMs<=0 || (now!==undefined && dateMs<=now+240000))
      throw new Error("Choose a valid due date ending more than four minutes from now (UTC).");
    const w=encodeRoute(vault,route);
    return {entry:{label:label.trim(),amount:formatAmount(units),date,route},units,deadline,w};
  });
  if (new Set(rows.map(row=>row.w)).size!==rows.length) throw new Error("Duplicate route.");
  totalPayment(rows.map(row=>row.units));
  const manifest=rows.map(row=>row.entry);
  const sc=xdr.ScVal;
  const group=sc.scvBytes(hash(new TextEncoder().encode(JSON.stringify(["PayTag/custom/v1",vault,manifest]))));
  return rows.map(({entry,units,deadline,w})=>{
    const id=BigInt(entry.route);
    const fields={
      due:sc.scvU64(BigInt(Date.parse(deadline)/1000)),face:nativeToScVal(units,{type:"i128"}),
      group,id:sc.scvU64(id),partial:sc.scvBool(false),
    };
    const terms=sc.scvMap(Object.entries(fields).map(([key,val])=>new xdr.ScMapEntry({key:sc.scvSymbol(key),val})));
    const fee={ref:"F-"+id.toString(36).toUpperCase(),label:entry.label,units:String(units),due:deadline,route:entry.route,w};
    return {name:entry.label,id,units,deadline,terms,fee,entry};
  });
}
