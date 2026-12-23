import {recording02Due, recording02Fees} from "../../../../packages/stellar/src/registration";
import {formatAmount} from "../../../../packages/domain/src/money";
import Demo from "./demo";

export const metadata = {title: "Try Demo · PayTag Batch", description: "Practice a simulated invoice checkout without a wallet."};

// Mirror Recording 02 amounts with a separate fixture vault and synthetic tags.
const vault = "CACQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQLC2U";
export default function Page() {
  const samples=recording02Fees.map(([label,cents],index)=>({
    label,amount:formatAmount(BigInt(cents)*100000n),date:recording02Due.slice(0,10),route:String(201+index)
  }));
  return <Demo samples={samples} vault={vault}/>;
}
