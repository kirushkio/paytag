import {expect, test} from "@playwright/test";
import {readFileSync} from "node:fs";
import {recording02Fees, recording02Due} from "../../packages/stellar/src/registration.ts";
import {Networks} from "@stellar/stellar-sdk";

for (const recording of [0,2,3]) {
test(recording ? "Recording 0"+recording+" review keeps prior paid invoices separate from five new fees" : "wallet login separates the demo from paid receipts and locks pending checkout", async ({page})=>{
  await page.setViewportSize({width:390,height:850});
  const hash = "f".repeat(64);
  const proof=JSON.parse(readFileSync("apps/web/app/judge-proof/verified.json","utf8")) as
    {hash:string;ledger:number;batch:string;items:{label:string;route:string;units:string}[]}[];
  const priorCount=recording*5;
  const recordingFees=[
    ...proof.flatMap(({hash,ledger,batch,items})=>items.map(item=>({...item,ref:"prior-"+item.route,
      hash,ledger,batch,paid:"2026-12-23T12:22:33Z"}))),
    ...(recording===3 ? recording02Fees.map(([label,cents],i)=>({ref:"REC-20"+(i+1),label,route:String(201+i),
      units:String(cents*100000),due:recording02Due,w:"fixture",hash:"b".repeat(64),batch:"test-previous",
      paid:"2026-12-23T15:13:03Z",ledger:6403025,transfer:"fixture-t"+i,allocation:"fixture-a"+i})) : []),
    ...recording02Fees.map(([label,cents],i)=>({ref:"REC-"+recording+"0"+(i+1),label,route:String(recording*100+1+i),
      units:String(cents*100000),due:recording02Due,w:"fixture"}))
  ];
  let pending = false;
  let settled = false;
  let unlocked = false;
  let payer = "";
  await page.route("https://horizon-testnet.stellar.org/**", route => route.fulfill({status:404}));
  await page.route("**/api/statement", async route => {
    const body = route.request().postDataJSON();
    switch (body.action) {
      case "challenge": return route.fulfill({json:{message:
        "PayTag Batch · View private Testnet invoices and receipts\n" + new URL(page.url()).origin +
        "\nCustomer " + payer + "\nNo payment authorized.\nChallenge " + "a".repeat(64)}});
      case "unlock": unlocked = true; return route.fulfill({json:{ok:true}});
      case "lock": unlocked = false; return route.fulfill({json:{ok:true}});
      case "read":
        expect(unlocked).toBe(true);
        return route.fulfill({json:{local:true,pending: pending ? hash : undefined,
          fees:recording?recordingFees.map((row,i)=>settled && i>=priorCount ?
            {...row,hash,ledger:7000000,paid:"2026-12-24T00:00:00Z",batch:"fixture",transfer:"t"+i,allocation:"a"+i} : row):["Tuition","Examination","Library","Laboratory","Transportation"].map((label,i)=>({
            label,ref:"INV-"+(101+i),units:String([50000000,20000000,10000000,10000000,5000000][i]),
            route:String(i+1),due:"2027-01-15T12:00:00Z",w:"sample",
            ...([2,3].includes(i)?{hash,ledger:6395564,paid:"2026-12-23T00:00:00Z",batch:"batch",transfer:"t"+i,allocation:"a"+i}:{})
          }))}});
      default: throw new Error("Unexpected action");
    }
  });
  await page.addInitScript(passphrase=>{
    window.addEventListener("message",({data})=>{
      if (data?.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
      const publicKey = document.querySelector(".trustAccount code")?.textContent;
      window.postMessage({source:"FREIGHTER_EXTERNAL_MSG_RESPONSE",messagedId:data.messageId,
        publicKey,signerAddress:publicKey,isConnected:true,isAllowed:true,
        signedBlob:data.type === "SUBMIT_BLOB" && data.networkPassphrase === passphrase ? "mock" : null,
        networkDetails:{network:"TESTNET",networkPassphrase:passphrase}},location.origin);
    });
  }, Networks.TESTNET);
  await page.goto("/customer");
  const unlock=page.getByRole("button",{name:"Unlock with Varial"});
  test.skip(!await unlock.count(), "Requires release and Testnet configuration.");
  payer = (await page.locator(".trustAccount code").textContent())!;
  await unlock.click();
  await expect(page.locator(".receipts")).toContainText("Library + Laboratory");
  await expect(page.locator(".receipts")).toContainText("2.00 USDC");
  const amount=recording?"4.00":"7.50";
  if(recording) {
    await expect(page.locator(".receiptLine")).toHaveCount(priorCount);
    await expect(page.locator(".receipts details")).toHaveCount(recording+1);
  }
  await expect(page.locator(".balance")).toContainText(amount+" USDC");
  await expect(page.getByRole("checkbox")).toHaveCount(recording?5:3);
  await page.getByText("Select all").click();
  await expect(page.locator(".amount")).toContainText(amount);
  await expect(page.getByRole("checkbox",{name:/Transportation/})).toBeChecked();
  await page.getByRole("button",{name:"Review selection"}).click();
  await expect(page.getByRole("dialog")).toContainText("Pay "+amount+" USDC with Varial");
  await expect(page.getByRole("dialog")).toContainText("One pay_batch transaction");
  await expect(page.locator("dialog summary small")).toHaveCount(recording?5:3);
  await page.keyboard.press("Escape");
  await page.emulateMedia({media:"print"});
  await expect(page.locator(".receipts")).toBeVisible();
  await page.emulateMedia({media:"screen"});
  pending=true;
  await page.getByRole("button",{name:"Refresh"}).click();
  await expect(page.getByText("Pending payment")).toBeVisible();
  await expect(page.getByRole("checkbox").first()).toBeDisabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (recording) {
    pending=false;
    settled=true;
    await page.getByRole("button",{name:"Refresh"}).click();
    await expect(page.locator(".access").getByText(/Payment verified/)).toBeVisible();
    await expect(page.getByText(/0.00 USDC outstanding/)).toBeVisible();
    await expect(page.getByText("No open invoices yet. Merchant must register invoices first.")).toBeVisible();
    await expect(page.locator(".receiptLine [data-state=Paid]")).toHaveCount(priorCount+5);
    await expect(page.locator(".receipts details")).toHaveCount(recording+2);
    const latest=page.locator(".receipts details").first();
    await expect(latest).toContainText(hash);
    await expect(latest).toContainText("4.00 USDC");
    await expect(latest.getByText(/^Allocation a/)).toHaveCount(5);
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(page.locator(".vaultFigures")).toContainText(recording===3?"22.00 USDC":"18.00 USDC");
  }
  await page.getByText("Lock statement").click();
  await expect(page.locator(".receipts")).toHaveCount(0);
});
}
