import {ArrowRight} from "lucide-react";
import {Brand} from "./brand";
import "./home.css";

export const metadata = {
  title: "PayTag Batch",
  description: "One checkout. Multiple invoices. Automatic reconciliation on Stellar.",
};

function Artwork({wallet=false}: {wallet?: boolean}) {
  const id = wallet ? "mint" : "blue";
  return <svg className="modeArt" aria-hidden="true" viewBox="0 0 300 170" fill="none">
    <defs>
      <linearGradient id={id} x2="0.7" y2="1">
        <stop stopColor={wallet ? "#9effea" : "#bacaff"}/>
        <stop offset="1" stopColor={wallet ? "#149d97" : "#4666f5"}/>
      </linearGradient>
    </defs>
    <g stroke="currentColor" opacity=".35">
      {[0,1,2].map(i=><ellipse key={i} cx="150" cy="115" rx={100+i*22} ry={26+i*10}/>)}
    </g>
    {wallet ? <g transform="rotate(-7 150 90)">
      <rect x="82" y="39" width="134" height="93" rx="16" fill="#0e626e" stroke="#4ed1bd"/>
      <rect x="99" y="31" width="106" height="68" rx="10" transform="rotate(-10 99 31)" fill="#c7fff4"/>
      <rect x="93" y="40" width="110" height="68" rx="10" fill="#339d9d"/>
      <rect x="81" y="53" width="138" height="88" rx="15" fill="url(#mint)" stroke="#adfff4"/>
      <path d="M99 72h37" stroke="#146365" strokeWidth="5" strokeLinecap="round"/>
      <rect x="175" y="79" width="52" height="36" rx="12" fill="#103b50" stroke="#9cf8de"/>
      <circle cx="192" cy="97" r="6" fill="#8bffe4"/>
    </g> : <g>
      {[-16,15].map(angle=><rect key={angle} x="98" y="29" width="105" height="113" rx="13"
        transform={`rotate(${angle} 150 135)`} fill="#2e49ae" stroke="#849dfd"/>)}
      <rect x="97" y="14" width="106" height="124" rx="13" fill="url(#blue)" stroke="#c9d6ff"/>
      <path d="M117 36h34" stroke="#324ba6" strokeWidth="6" strokeLinecap="round"/>
      {[61,83,105].map(y=><g key={y} transform={`translate(112 ${y})`} stroke="white" strokeLinecap="round">
        <path d="M0 0l4 4 8-9" strokeWidth="3"/><path d="M26 0h43" strokeWidth="5" opacity=".8"/>
      </g>)}
      <circle cx="202" cy="119" r="25" fill="#172d74" stroke="#bbcbff" strokeWidth="2"/>
      <path d="M196 108v22l17-11z" fill="white"/>
    </g>}
  </svg>;
}

export default function Home() {
  return <main className="home">
    <div>
      <h1><Brand/></h1>
      <p>{metadata.description}</p>
      <nav aria-label="Choose an app mode">
        <a href="/demo">
          <Artwork/>
          <h2>Try Demo <ArrowRight/></h2>
          <p>Simulate a five-invoice checkout. No wallet or sign-in needed.</p>
        </a>
        <a href="/customer">
          <Artwork wallet/>
          <h2>Live Wallet App <ArrowRight/></h2>
          <p>Use Varial on Stellar Testnet as a merchant or customer.</p>
        </a>
      </nav>
    </div>
  </main>;
}
