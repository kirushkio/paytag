import {test,expect} from "@playwright/test";

for (const path of ["/","/judge-proof"]) {
  test("public evidence works without a wallet or JavaScript at "+path, async({browser})=>{
    const page=await browser.newPage({javaScriptEnabled:false,viewport:{width:320,height:800}});
    const requests:string[]=[];
    page.on("request",r=>requests.push(r.url()));
    await page.goto(path);
    await expect(page.getByRole("heading",{name:"Judge Proof"})).toBeVisible();
    await expect(page.getByText("14.00 USDC",{exact:true})).toBeVisible();
    await expect(page.locator("button,input,form")).toHaveCount(0);
    await expect(page.getByText("Open invoices")).toHaveCount(0);
    const links=page.locator('a[href^="https://horizon-testnet.stellar.org/transactions/"]');
    await expect(links).toHaveCount(3);
    for(const summary of await page.locator("summary").all()) await summary.click();
    await expect(page.locator(".proofRow:visible")).toHaveCount(10);
    const ids=await page.locator(".proofRow code").allTextContents();
    expect(new Set(ids).size).toBe(30);
    expect(requests.some(url=>url.includes("/api/statement"))).toBe(false);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.close();
  });
}
