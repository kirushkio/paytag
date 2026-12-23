import { expect, test } from "@playwright/test";
import { Networks, Transaction } from "@stellar/stellar-sdk/base";
import { TESTNET } from "../../packages/stellar/src/network.ts";

test("selecting a role builds only its Testnet USDC trustline and respects cancellation", async ({page}) => {
  // Exercise the installed Varial SDK with a rejecting extension. Block all live Horizon requests.
  await page.route("https://horizon-testnet.stellar.org/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    expect(request.method()).toBe("GET");
    if (path === "/") {
      await route.fulfill({json: {network_passphrase: Networks.TESTNET, current_protocol_version: 30}});
    } else {
      expect(path).toMatch(/^\/accounts\/G[A-Z2-7]{55}$/);
      await route.fulfill({json: {account_id: path.slice(10), sequence: "123", balances: []}});
    }
  });
  const messages: {transactionXdr: string; accountToSign: string; networkPassphrase: string}[] = [];
  await page.exposeFunction("recordVarialRequest", (message: typeof messages[number]) => messages.push(message));
  await page.addInitScript(passphrase => {
    window.addEventListener("message", async ({data}) => {
      if (data?.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
      const response = {
        source: "FREIGHTER_EXTERNAL_MSG_RESPONSE",
        messagedId: data.messageId,
        publicKey: document.querySelector(".trustAccount code")?.textContent,
        isConnected: true,
        networkDetails: {network: "TESTNET", networkPassphrase: passphrase},
      };
      if (data.type === "SUBMIT_TRANSACTION") {
        await Reflect.get(window, "recordVarialRequest")(data);
        Object.assign(response, {apiError: {code: "REJECTED"}});
      }
      window.postMessage(response, location.origin);
    });
  }, Networks.TESTNET);
  await page.goto("/customer");
  const selector = page.getByRole("combobox", {name: "Varial account"});
  test.skip(!await selector.count(), "Requires the three Testnet role addresses at build time.");
  const create = page.getByRole("button", {name: "Create USDC Trustline"});
  for (const role of ["Customer", "Merchant", "Treasury"]) {
    await selector.selectOption(role);
    await expect(create).toBeEnabled();
    await create.click();
    await expect(page.getByRole("region",{name:"USDC trustline"}).getByRole("status")).toContainText("Signing cancelled");
    await expect(create).toBeEnabled();
    const message = messages.at(-1)!;
    expect(message.networkPassphrase).toBe(Networks.TESTNET);
    expect(message.accountToSign).toEqual(await page.locator(".trustAccount code").textContent());
    const tx = new Transaction(message.transactionXdr, Networks.TESTNET);
    expect(tx.source).toBe(message.accountToSign);
    expect(tx.fee).toBe("100");
    expect(tx.operations).toHaveLength(1);
    const operation = tx.operations[0]!;
    expect(operation.type).toBe("changeTrust");
    if (operation.type === "changeTrust" && "issuer" in operation.line) {
      expect(operation.line.issuer).toBe(TESTNET.issuer);
      expect(operation.line.code).toBe("USDC");
      expect(operation.limit).toBe("922337203685.4775807");
    } else {
      throw new Error("Expected a classic asset trustline");
    }
  }
  expect(messages).toHaveLength(3);
});
