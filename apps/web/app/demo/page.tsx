import {recording02Due, recording02Fees} from "../../../../packages/stellar/src/registration";
import {encodeRoute} from "../../../../packages/stellar/src/routes";
import Demo from "./demo";

export const metadata = {title: "Try Demo · PayTag Batch", description: "Practice a simulated invoice checkout without a wallet."};

// Mirror Recording 02 amounts with a separate fixture vault and synthetic tags.
const vault = "CACQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQKBIFAUCQLC2U";
export default function Page() {
  const invoices = recording02Fees.map(([label,cents],index)=>{
    const route=String(201+index);
    return {ref:"DEMO-"+route,label,units:String(BigInt(cents)*100000n),
      due:recording02Due,route,w:encodeRoute(vault,route)};
  });
  return <Demo invoices={invoices} vault={vault}/>;
}
