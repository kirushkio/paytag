import {expect,test} from "@playwright/test";
import {Networks} from "@stellar/stellar-sdk";

for(const live of [false,true]) test((live?"Live Merchant":"Demo")+" validates drafts and limits registration to five",async({page})=>{
  await page.setViewportSize({width:375,height:900});
  await page.route("https://horizon-testnet.stellar.org/**",route=>route.fulfill({status:404}));
  const writes:string[]=[];
  page.on("request",request=>{if(request.method()!=="GET")writes.push(request.url());});
  await page.goto(live?"/customer":"/demo");
  if(live) await page.getByLabel("Varial account").selectOption("Merchant");
  const add=page.getByRole("button",{name:"Add Invoice"});
  const register=page.getByRole("button",{name:"Register Invoices"});
  await expect(register).toBeDisabled();
  const fill=async(label:string,amount:string,date="2099-04-30")=>{
    await page.getByLabel("Invoice name").fill(label);
    await page.getByLabel("Amount (USDC)").fill(amount);
    await page.getByLabel("Due date").fill(date);
    await add.click();
  };
  await fill("Music","1","");
  await expect(register).toBeDisabled();
  await fill("   ","1");
  await expect(page.locator(".editor").getByRole("alert")).toContainText("name");
  await fill("Music","0");
  await expect(page.locator(".editor").getByRole("alert")).toContainText("positive");
  for(const name of ["Media","Dance","Art","Lab","Music"]) await fill(name,"0.25");
  await expect(add).toBeDisabled();
  const drafts=page.locator(".editor .invoiceBoard");
  await expect(drafts.locator("[data-state=Draft]")).toHaveCount(5);
  const routes=await drafts.locator("code").allTextContents();
  expect(new Set(routes).size).toBe(5);
  await expect(page.locator(".editorFooter")).toContainText("1.25 USDC");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  if (!live) {
    await register.click();
    await expect(page.locator("[data-state=Open]")).toHaveCount(5);
    await page.getByText("Unlock demo statement").click();
    await page.getByText("Select all").click();
    await page.getByRole("button",{name:"Review selection"}).click();
    expect(await page.locator("dialog code").allTextContents()).toEqual(routes);
    await page.getByText("Pay Demo",{exact:true}).click();
    await page.getByText("Approve once").click();
    await page.getByText("View Merchant dashboard").click();
    await expect(page.locator(".demoRow b.done")).toHaveCount(5);
    await page.getByText("View Treasury").click();
    await expect(page.locator(".balance")).toContainText("1.25 USDC");
    await page.getByText("Reset demo").click();
    await expect(register).toBeDisabled();
  }
  expect(writes).toEqual([]);
});

for(const role of ["Merchant","Treasury"]) test(role+" read-only board shows proof and has no checkout",async({page})=>{
  await page.route("https://horizon-testnet.stellar.org/**",r=>r.fulfill({status:404}));
  await page.addInitScript(passphrase=>{
    window.addEventListener("message",({data})=>{
      if (data?.source!=="FREIGHTER_EXTERNAL_MSG_REQUEST") return;
      const publicKey=document.querySelector(".trustAccount code")?.textContent;
      window.postMessage({source:"FREIGHTER_EXTERNAL_MSG_RESPONSE",messagedId:data.messageId,
        publicKey,signerAddress:publicKey,isConnected:true,isAllowed:true,signedBlob:"fixture",
        networkDetails:{network:"TESTNET",networkPassphrase:passphrase}},location.origin);
    });
  },Networks.TESTNET);
  let address="";
  await page.route("**/api/statement",r=>{
    const body=r.request().postDataJSON();
    expect(body.role).toBe(role);
    if(body.action==="challenge") return r.fulfill({json:{message:
      "PayTag Batch · View private Testnet invoices and receipts\n"+new URL(page.url()).origin+
      "\n"+role+" "+address+"\nNo payment authorized.\nChallenge "+"a".repeat(64)}});
    if(body.action==="read")return r.fulfill({json:{local:true,fees:[{ref:"F-TEST",label:"Media",w:"fixture",
      units:"2500000",route:"10",due:"2099-04-30",hash:"f".repeat(64),paid:"2026-12-23",ledger:7000000,
      batch:"fixture",transfer:"transfer",allocation:"allocation"}]}});
    expect(["unlock","lock"]).toContain(body.action);
    return r.fulfill({json:{ok:true}});
  });
  await page.goto("/customer");
  await page.getByLabel("Varial account").selectOption(role);
  address=(await page.locator(".trustAccount code").first().textContent())!;
  await page.getByText("Unlock board with Varial").click();
  await expect(page.locator(".editor [data-state=Paid]")).toHaveCount(1);
  await expect(page.locator(".receipts")).toContainText("Ledger 7000000");
  await expect(page.locator(".receipts")).toContainText("f".repeat(64));
  await expect(page.locator(".receipts")).toContainText("Allocation allocation");
  await expect(page.locator("button").filter({hasText:"Review selection"})).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.getByText("Lock statement").click();
  await expect(page.locator(".receipts")).toHaveCount(0);
});
