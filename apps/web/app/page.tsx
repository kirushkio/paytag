import {ArrowDown, ArrowUpRight, CirclePlay, FileCheck2, Tags, Wallet} from "lucide-react";
import Proof from "./proof";

export const metadata = {
  title: "PayTag Batch · Stellar invoice payments",
  description: "One checkout. Multiple invoices. Automatic reconciliation on Stellar.",
};

function Introduction() {
  return <section className="overview" aria-labelledby="product">
    <h1 id="product">PayTag <span>Batch</span></h1>
    <p className="pitch">One checkout. Multiple invoices. Automatic reconciliation on Stellar.</p>
    <nav aria-label="Explore PayTag">
      <a href="#proof">Judge Proof <ArrowDown size={17}/></a>
      <a href="/customer">Live Customer Demo</a>
      <a href="https://github.com/kirushkio/paytag#readme">GitHub README <ArrowUpRight size={17}/></a>
      <a href="/PayTag-Batch.mp4"><CirclePlay size={18}/> Demo Video</a>
    </nav>
    <div className="explain">
      <div><h2>Problem</h2>
        <p>Merchants receiving USDC can struggle to match payments to invoices, especially when amounts are identical.</p>
      </div>
      <div><h2>Solution</h2>
        <p>PayTag gives each invoice a unique muxed W-address route into one Soroban vault. Customers pay multiple invoices in one atomic <code>pay_batch</code> transaction. All payments succeed together or none do. The dashboard automatically reconciles each invoice with its own allocation and receipt line.</p>
      </div>
    </div>
    <ol>
      <li><Tags/>Merchant registers invoices with unique W routes.</li>
      <li><Wallet/>Customer selects invoices and approves one Varial payment.</li>
      <li><FileCheck2/>PayTag verifies tagged transfers and marks each invoice Paid.</li>
    </ol>
  </section>;
}

export default function Home() {
  return <Proof intro={<Introduction/>}/>;
}
