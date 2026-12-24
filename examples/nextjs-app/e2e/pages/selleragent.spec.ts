import { test, expect, type Page } from "@playwright/test";

const FRAME_URL = "https://rozo.ai/agent-embed";

/** Stands in for the live chat frame, so these tests never reach rozo.ai. */
const fakeFrame = (signalsReady: boolean) => `<!doctype html>
<title>Fake chat</title>
<input aria-label="Message">
<button data-type="rozo-agent:close">Close</button>
<button data-type="rozo-agent:minimize">Minimize</button>
<button data-type="rozo-agent:other">Other</button>
<script>
const send = (type) => parent.postMessage({ type }, "*");
for (const button of document.querySelectorAll("button"))
  button.onclick = () => send(button.dataset.type);
if (${signalsReady}) send("rozo-agent:ready");
</script>`;

/** Opens the page with the fake frame; returns a counter of frame loads. */
async function visit(page: Page, { ready = true } = {}) {
  const state = { ready, loads: 0, urls: [] as string[] };
  await page.route(/^https:\/\/([^/]+\.)?rozo\.ai\//, async (route) => {
    state.urls.push(route.request().url());
    if (route.request().url() !== FRAME_URL) return route.abort();
    state.loads += 1;
    await route.fulfill({
      contentType: "text/html",
      body: fakeFrame(state.ready),
    });
  });
  await page.goto("/selleragent");
  return state;
}

const bubble = (page: Page) =>
  page.getByRole("button", { name: "Chat", exact: true });
const panel = (page: Page) => page.getByRole("dialog", { name: "Chat" });
const fallbackClose = (page: Page) =>
  page.getByRole("button", { name: "Close chat" });
const chat = (page: Page) => page.frameLocator('iframe[title="Rozo chat"]');

test.describe("desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("page keeps its heading, shows the script line and offers no download", async ({
    page,
  }) => {
    const state = await visit(page);
    await expect(page).toHaveTitle("Seller agent. For chats.");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Seller agent.For chats.",
    );
    await expect(page.locator("code")).toHaveText(
      '<script src="https://demo.rozo.ai/selleragent/embed.js" defer></script>',
    );
    await expect(bubble(page)).toBeVisible();
    await expect(page.locator("[download]")).toHaveCount(0);
    await expect(page.getByText(/download/i)).toHaveCount(0);
    expect(state.urls).toEqual([]); // nothing is requested before the first click
  });

  test("one click opens a floating panel that leaves the page usable", async ({
    page,
  }) => {
    const state = await visit(page);
    const before = await page.locator("main").boundingBox();
    await bubble(page).click();
    await expect(panel(page)).toBeVisible();
    await expect(chat(page).getByLabel("Message")).toBeVisible();
    await expect(fallbackClose(page)).toBeHidden();

    await expect
      .poll(() => panel(page).boundingBox())
      .toEqual({ x: 1280 - 420 - 16, y: 16, width: 420, height: 800 - 32 });
    expect(await page.locator("main").boundingBox()).toEqual(before);
    expect(
      await page.evaluate(() => document.elementFromPoint(100, 400)?.tagName),
    ).toBe("MAIN");
    expect(
      await page.evaluate(() => document.documentElement.style.overflow),
    ).toBe("");
    expect(state.urls).toEqual([FRAME_URL]);
  });

  test("the frame has the expected attributes", async ({ page }) => {
    await visit(page);
    await bubble(page).click();
    const frame = page.locator("iframe");
    await expect(frame).toHaveCount(1);
    await expect(frame).toHaveAttribute("src", FRAME_URL);
    await expect(frame).toHaveAttribute("title", "Rozo chat");
    await expect(frame).toHaveAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox",
    );
    await expect(frame).toHaveAttribute("allow", "clipboard-write");
    await expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
  });

  test("close and minimize hide the panel and keep the chat mounted", async ({
    page,
  }) => {
    const state = await visit(page);
    await bubble(page).click();
    await chat(page).getByLabel("Message").fill("still here");
    const element = await page.locator("iframe").elementHandle();

    for (const name of ["Close", "Minimize"]) {
      await chat(page).getByRole("button", { name }).click();
      await expect(panel(page)).toBeHidden();
      await expect(bubble(page)).toBeFocused();
      await bubble(page).click();
      await expect(panel(page)).toBeVisible();
      await expect(chat(page).getByLabel("Message")).toHaveValue("still here");
    }
    expect(
      await page
        .locator("iframe")
        .evaluate((node, original) => node === original, element),
    ).toBe(true);
    expect(state.loads).toBe(1);
  });

  test("Escape in the host page closes the panel", async ({ page }) => {
    await visit(page);
    await bubble(page).click();
    await expect(panel(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(bubble(page)).toBeFocused();
  });

  test("messages from another origin or source, or of another type, are ignored", async ({
    page,
  }) => {
    await visit(page, { ready: false });
    await bubble(page).click();
    await expect(chat(page).getByLabel("Message")).toBeVisible();

    await page.evaluate(async (origin) => {
      const frame = [...document.querySelectorAll("div")]
        .map((node) => node.shadowRoot?.querySelector("iframe"))
        .find(Boolean)!;
      const data = { type: "rozo-agent:close" };
      const ready = { type: "rozo-agent:ready" };
      for (const message of [ready, data]) {
        // Right source, wrong origin; then right origin, wrong source.
        window.dispatchEvent(
          new MessageEvent("message", {
            data: message,
            origin: "https://example.com",
            source: frame.contentWindow,
          }),
        );
        window.dispatchEvent(
          new MessageEvent("message", { data: message, origin, source: window }),
        );
      }
      // Right origin and source, unusable data.
      for (const bad of [null, "rozo-agent:close", { type: 1 }])
        window.dispatchEvent(
          new MessageEvent("message", {
            data: bad,
            origin,
            source: frame.contentWindow,
          }),
        );
      const delivered = new Promise((resolve) =>
        window.addEventListener("message", resolve, { once: true }),
      );
      window.postMessage(data, "*");
      await delivered;
    }, "https://rozo.ai");
    await chat(page).getByRole("button", { name: "Other" }).click();

    await expect(panel(page)).toBeVisible();
    await expect(fallbackClose(page)).toBeVisible(); // still not ready

    // The same message from the frame itself does work.
    await chat(page).getByRole("button", { name: "Close" }).click();
    await expect(panel(page)).toBeHidden();
  });

  test("a frame that never signals ready gets a notice, and Retry reloads it", async ({
    page,
  }) => {
    await page.clock.install();
    const state = await visit(page, { ready: false });
    await bubble(page).click();
    await expect(chat(page).getByLabel("Message")).toBeVisible();
    await expect(fallbackClose(page)).toBeVisible();
    const notice = page.getByText("Chat failed to load.");
    await page.clock.runFor(8_000);
    await expect(notice).toBeHidden();
    await page.clock.runFor(4_000);
    await expect(notice).toBeVisible();
    await expect(fallbackClose(page)).toBeVisible();
    const link = page.getByRole("link", { name: "Open chat in a new tab" });
    await expect(link).toHaveAttribute("href", "https://rozo.ai/chat");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener");

    state.ready = true;
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(notice).toBeHidden();
    await expect(fallbackClose(page)).toBeHidden();
    await expect(page.locator("iframe")).toHaveCount(1);
    expect(state.loads).toBe(2);
    await page.clock.runFor(12_000);
    await expect(notice).toBeHidden();
  });

  test("including the script twice draws one widget", async ({ page }) => {
    await visit(page);
    await expect(bubble(page)).toBeVisible();
    await page.addScriptTag({ url: "/selleragent/embed.js" });
    await expect(bubble(page)).toHaveCount(1);
  });
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the panel is full screen and locks page scroll only while open", async ({
    page,
  }) => {
    await visit(page, { ready: false });
    const overflow = () =>
      page.evaluate(() => [
        document.documentElement.style.overflow,
        document.body.style.overflow,
      ]);
    await page.evaluate(() => {
      document.body.style.overflow = "auto";
    });
    await bubble(page).click();
    await expect
      .poll(() => panel(page).boundingBox())
      .toEqual({ x: 0, y: 0, width: 390, height: 844 });
    expect(await overflow()).toEqual(["hidden", "hidden"]);

    // The frame is not ready, so the loader's own button is the way out.
    await fallbackClose(page).click();
    await expect(panel(page)).toBeHidden();
    expect(await overflow()).toEqual(["", "auto"]);
  });

  test("the panel follows the visual viewport when the keyboard opens", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const fake = Object.assign(new EventTarget(), {
        width: 390,
        height: 844,
        offsetTop: 0,
        offsetLeft: 0,
        scale: 1,
      });
      Object.defineProperty(window, "visualViewport", { value: fake });
    });
    await visit(page);
    await bubble(page).click();
    const resize = (height: number, offsetTop: number) =>
      page.evaluate(
        (next) => {
          Object.assign(window.visualViewport!, next);
          window.visualViewport!.dispatchEvent(new Event("resize"));
        },
        { height, offsetTop },
      );
    await resize(500, 40);
    await expect
      .poll(() => panel(page).boundingBox())
      .toEqual({ x: 0, y: 40, width: 390, height: 500 });
    await resize(844, 0);
    await expect
      .poll(() => panel(page).boundingBox())
      .toEqual({ x: 0, y: 0, width: 390, height: 844 });
  });
});
