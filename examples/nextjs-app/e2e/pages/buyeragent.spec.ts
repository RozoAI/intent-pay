import { test, expect } from "@playwright/test";

test("Buyer Agent opens only selected ROZO flows and links to setup", async ({ page }) => {
  await page.goto("/buyeragent");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Buyer agent.");
  for (const [name, path] of [
    ["Buy a gift card", "?gift=1"],
    ["Top up a phone", "?airtime=1"],
    ["Open ROZO Chat", ""],
  ]) {
    const link = page.getByRole("link", { name });
    await expect(link).toHaveAttribute("href", "https://rozo.ai/chat" + path);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
  }
  await expect(page.getByRole("link", { name: "For agents" })).toHaveAttribute("href", "https://rozo.ai/#agents");
  await expect(page.getByRole("link", { name: "API docs" })).toHaveAttribute("href", "https://docs.rozo.ai/integration/buyer-api");
  await expect(page.getByText(/Payments are real/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
