import { test, expect } from "@playwright/test";

for (const width of [1280, 768, 390, 320]) {
  test(`select the equal fees separately and together at ${width}px`, async ({page}) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/demo");
    await page.getByText("Load 5 examples").click();
    await page.getByText("Register Invoices").click();
    await page.getByText("Unlock demo statement").click();
    const review = page.getByRole("button", {name: "Review selection"});
    const total = page.locator(".amount");
    await expect(total).toContainText("0.00");
    await page.getByRole("button", { name: "Select all" }).click();
    await expect(total).toContainText("4.00");
    await page.getByRole("button", { name: "Deselect all" }).click();
    await expect(review).toBeDisabled();
    await page.getByRole("checkbox", {name: /Library/}).check();
    await expect(total).toContainText("0.50");
    await expect(page.getByRole("checkbox", {name: /Laboratory/})).not.toBeChecked();
    await page.getByRole("checkbox", {name: /Laboratory/}).check();
    await expect(total).toContainText("1.00");
    await review.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("details")).toHaveCount(2);
    for (const summary of await dialog.locator("summary").all()) await summary.click();
    const routes = await dialog.locator("code").allTextContents();
    expect(new Set(routes).size).toBe(2);
    expect(routes.every(route => /^W[A-Z2-7]{68}$/.test(route))).toBe(true);
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(review).toBeFocused();
    await page.getByRole("button", {name: "Select all"}).click();
    await expect(total).toContainText("4.00");
    await page.getByRole("button", {name: "Help"}).click();
    await expect(dialog).toContainText("Never send funds");
    await page.getByRole("button", {name: "Close"}).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
