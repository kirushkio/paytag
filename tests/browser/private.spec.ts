import {expect, test} from "@playwright/test";
import {Networks} from "@stellar/stellar-sdk";

test("wallet login separates the demo from paid receipts and locks pending checkout", async ({page})=>{
  await page.setViewportSize({width:390,height:850});
  const hash = "f".repeat(64);
  let pending = false;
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
          fees:["Tuition","Examination","Library","Laboratory","Transportation"].map((label,i)=>({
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
  await expect(page.locator(".balance")).toContainText("7.50 USDC");
  await expect(page.getByRole("checkbox")).toHaveCount(3);
  await page.getByText("Select all").click();
  await expect(page.locator(".amount")).toContainText("7.50");
  await expect(page.getByRole("checkbox",{name:/Transportation/})).toBeChecked();
  await page.getByRole("button",{name:"Review selection"}).click();
  await expect(page.getByRole("dialog")).toContainText("Pay 7.50 USDC with Varial");
  await page.keyboard.press("Escape");
  await page.emulateMedia({media:"print"});
  await expect(page.locator(".receipts")).toBeVisible();
  await page.emulateMedia({media:"screen"});
  pending=true;
  await page.getByRole("button",{name:"Refresh"}).click();
  await expect(page.getByText("Pending payment")).toBeVisible();
  await expect(page.getByRole("checkbox").first()).toBeDisabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByText("Lock statement").click();
  await expect(page.locator(".receipts")).toHaveCount(0);
});
