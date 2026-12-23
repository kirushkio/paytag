import {ArrowUpRight, CheckCircle2, ChevronDown, ShieldCheck} from "lucide-react";
import {formatAmount, totalPayment} from "../../../packages/domain/src/money";
import {Brand} from "./brand";
import batches from "./judge-proof/verified.json";

const vault = "CAXGUYMOAYK6BV3KDXP2Y4J2DQ5JAXZMHBS5Z4JTTB2PPMWOCG6RGZEX";
const sum = (items: typeof batches[number]["items"]) =>
  formatAmount(totalPayment(items.map(item=>BigInt(item.units))));
const paid = batches.flatMap(batch=>batch.items);

// Fixed public evidence only. No wallet, user session, or database access.
export default function Proof({intro}: {intro?: React.ReactNode}) {
  const Heading = intro ? "h2" : "h1";
  return <>
    <header><div className="wrap bar"><Brand/><span className="network"><i/>Stellar Testnet</span></div></header>
    <main className="wrap proof">
      {intro}
      <div className="proofHero" id="proof">
        <div><div className="college"><ShieldCheck size={19}/>PUBLIC RECORD · READ ONLY</div>
          <Heading>Judge Proof</Heading>
          <p>All {paid.length} invoices paid in {batches.length} batches. No wallet or sign-in needed.</p>
        </div>
        <div className="proofTotal"><span>Total settled</span><strong>{sum(paid)} USDC</strong>0.00 USDC outstanding</div>
      </div>
      <p>Compare the three 0.50 USDC payments in Batch 03. Each has its own route and allocation. Expand a batch to check the event IDs.</p>
      {batches.map(({hash,ledger,batch,items},i)=><section key={hash} className="proofBatch panel">
        <div className="proofHead">
          <h2>Batch 0{i+1} <span><CheckCircle2 size={15}/> Paid</span></h2>
          <strong>{sum(items)} USDC</strong>
        </div>
        <p>{items.map(item=>item.label).join(" + ")}</p>
        <a href={"https://horizon-testnet.stellar.org/transactions/"+hash} target="_blank" rel="noreferrer">
          Ledger {ledger} · View on Horizon <ArrowUpRight size={15}/><code>{hash}</code>
        </a>
        <details>
          <summary>{items.length} transfers and allocations <ChevronDown size={18}/></summary>
          {items.map(item=><div className="proofRow" key={item.route}>
            <b>{item.label} · {formatAmount(BigInt(item.units))} USDC</b>
            <div>Route <code>{item.route}</code></div>
            <div>Transfer <code>{item.transfer}</code></div>
            <div>Allocation <code>{item.allocation}</code></div>
          </div>)}
          <p>Batch event <code>{batch}</code></p>
        </details>
      </section>)}
      <div className="proofVault">Vault contract <code>{vault}</code></div>
      <p>This snapshot records verified Testnet transactions. Horizon history can expire after a Testnet reset.</p>
      <nav className="proofLinks"><a href="https://paytag-su4r.onrender.com/">Live app</a>
        <a href="/judge-proof">Judge Proof</a>
        <a href="https://github.com/kirushkio/paytag#readme">GitHub README</a>
        <a href="/customer">Private statement</a></nav>
    </main>
  </>;
}
