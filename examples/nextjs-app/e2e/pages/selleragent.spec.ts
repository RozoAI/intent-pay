import { test, expect } from "@playwright/test";

test("seller demo opens inline and downloads the script without navigating", async ({
  page,
}) => {
  await page.goto("/selleragent");
  const url = page.url();
  await page.getByRole("button", { name: "Open seller chat" }).click();
  const dialog = page.getByRole("dialog", { name: "Seller agent" });
  await expect(dialog).toBeVisible();
  const input = dialog.getByRole("textbox");
  await input.fill("MTN 500 08000000000");
  await input.press("Enter");
  await expect(input).toHaveValue("");
  await expect(dialog).not.toContainText("08000000000");
  await input.fill("MTN 500");
  await input.press("Enter");
  await expect(dialog).toContainText("MTN Nigeria · 500 NGN");
  const download = page.waitForEvent("download");
  await dialog.getByRole("link", { name: "Download embed.js" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("embed.js");
  expect(await file.failure()).toBeNull();
  await dialog.getByRole("button", { name: "Close chat" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL(url);
});
