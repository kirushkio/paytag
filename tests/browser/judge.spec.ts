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

test("homepage explains checkout and links to proof, customer access and playable video", async({page,request})=>{
  await page.goto("/");
  await expect(page.getByRole("heading",{level:1})).toHaveText("PayTag Batch");
  await expect(page.locator(".pitch")).toHaveText("One checkout. Multiple invoices. Automatic reconciliation on Stellar.");
  await expect(page.locator(".overview li")).toHaveCount(3);
  const nav=page.getByRole("navigation",{name:"Explore PayTag"});
  await expect(nav.getByText("Live Customer Demo")).toHaveAttribute("href","/customer");
  await expect(nav.getByText("GitHub README")).toHaveAttribute("href","https://github.com/kirushkio/paytag#readme");
  const video=await nav.getByText("Demo Video").getAttribute("href");
  const response=await request.get(video!,{headers:{Range:"bytes=0-31"}});
  expect(response.status()).toBe(206);
  expect(response.headers()["content-type"]).toContain("video/mp4");
  expect((await response.body()).toString("ascii")).toContain("ftyp");
  await nav.getByText("Judge Proof").click();
  await expect(page.locator("#proof")).toBeInViewport();
  await expect(page.locator(".proofBatch")).toHaveCount(3);
});
