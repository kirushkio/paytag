import {test,expect} from "@playwright/test";

for (const width of [320,1280]) {
  test(`wallet-free checkout, receipts and reset at ${width}px`, async({page})=>{
    await page.setViewportSize({width,height:840});
    const network:string[]=[];
    page.on("request",r=>{
      if(r.method()!=="GET" || r.url().includes("/api/") || new URL(r.url()).hostname!=="127.0.0.1") network.push(r.url());
    });
    await page.goto("/");
    await page.getByRole("link",{name:/Try Demo/}).click();
    await expect(page.getByText("Demo mode — simulated wallet.",{exact:true}).first()).toBeVisible();
    await page.getByText("Load 5 examples").click();
    await expect(page.locator(".invoiceBoard [data-state=Draft]")).toHaveCount(5);
    await expect(page.locator(".invoiceBoard time")).toHaveText(Array(5).fill("Apr 15, 2027"));
    await page.getByLabel("Laboratory W route").click();
    await expect(page.locator(".invoiceBoard details[open] code")).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.getByText("Register Invoices").click();
    await expect(page.locator(".invoiceBoard [data-state=Open]")).toHaveCount(5);
    await expect(page.getByText(/5 invoices registered/)).toBeVisible();
    expect(new Set(await page.locator(".demoList details code").allTextContents()).size).toBe(5);
    await page.getByText("Unlock demo statement").click();
    await expect(page.getByRole("checkbox")).toHaveCount(5);
    await page.getByLabel("Library W route").click();
    await expect(page.locator(".demoRow details[open] code")).toHaveText(/^W[A-Z2-7]{68}$/);
    await page.getByText("Select all",{exact:true}).click();
    await page.getByRole("button",{name:"Review selection"}).click();
    const dialog=page.getByRole("dialog");
    await expect(dialog).toContainText("4.00 USDC");
    await expect(dialog).toContainText("One pay_batch transaction");
    await expect(dialog.locator("summary small")).toHaveCount(5);
    await dialog.getByText("Pay Demo",{exact:true}).click();
    await expect(dialog).toContainText("Simulated Varial");
    await dialog.getByText("Approve once").click();
    await expect(dialog).toContainText("pay_batch");
    await expect(dialog).toContainText("5 tagged transfers matched to 5 allocations");
    await dialog.getByText("View Merchant dashboard").click();
    await expect(page.locator(".demoRow b.done")).toHaveCount(5);
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(page.locator(".balance")).toContainText("0.00 USDC");
    const receipt=page.locator(".demoReceipt");
    for(const line of await receipt.locator("summary").all()) await line.click();
    await expect(receipt.getByText(/Allocated /)).toHaveCount(5);
    expect(new Set(await receipt.locator("code").allTextContents()).size).toBe(5);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.getByText("View Treasury").click();
    await expect(page.locator(".balance")).toHaveText("Held in vault 4.00 USDC");
    await expect(page.locator(".summary")).toContainText("Collected 4.00 USDC");
    await expect(page.locator(".demoRow")).toHaveCount(5);
    await expect(page.locator(".demoReceipt")).toHaveCount(1);
    await page.getByText("Try again").click();
    await expect(page.getByText("Register Invoices")).toBeDisabled();
    await expect(receipt).toHaveCount(0);
    expect(network).toEqual([]);
  });
}

test("partial demo payments cannot repay settled invoices",async({page})=>{
  await page.goto("/demo");
  await page.getByText("Load 5 examples").click();
    await page.getByText("Register Invoices").click();
  await page.getByText("Unlock demo statement").click();
  await page.getByRole("checkbox",{name:/Library/}).check();
  for(const amount of ["0.50","3.50"]){
    await page.getByRole("button",{name:"Review selection"}).click();
    const dialog=page.getByRole("dialog");
    await expect(dialog.locator(".reviewTotal")).toContainText(amount);
    await dialog.getByText("Pay Demo",{exact:true}).click();
    await expect(dialog).toContainText("Simulated Varial");
    await dialog.getByText("Approve once").click();
    await expect(dialog).toContainText("pay_batch");
    await dialog.getByText("View Merchant dashboard").click();
    await expect(page.getByRole("checkbox",{name:/Library/})).toHaveCount(0);
    if(amount==="0.50"){
      await page.getByText("Pay remaining invoices").click();
      await page.getByText("Select all",{exact:true}).click();
    }
  }
  await expect(page.locator(".demoReceipt")).toHaveCount(2);
  await expect(page.locator(".demoReceipt details")).toHaveCount(5);
});
