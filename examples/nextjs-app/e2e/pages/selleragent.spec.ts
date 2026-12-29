import { test, expect, type Page } from "@playwright/test";

const FRAME_BASE = "https://rozo.ai/agent-embed/h/";
const FRAME_URL =
  FRAME_BASE +
  new URL(process.env.GATE_BASE_URL ?? "http://localhost:3000").hostname;
const PREVIEW_PATH = "/selleragent/bitgifty-preview";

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

/** Opens a page with the fake frame; returns the frame loads and any request to rozo.ai. */
async function visit(page: Page, { ready = true, path = "/selleragent" } = {}) {
  const state = { ready, loads: 0, urls: [] as string[] };
  page.on("request", (request) => {
    if (new URL(request.url()).hostname.endsWith("rozo.ai"))
      state.urls.push(request.url());
  });
  await page.route(FRAME_BASE + "*", async (route) => {
    state.loads += 1;
    await route.fulfill({
      contentType: "text/html",
      body: fakeFrame(state.ready),
    });
  });
  await page.goto(path);
  return state;
}

/** Serves a stand-in for somebody else's page that includes the script. */
async function hostPage(page: Page, html: string, csp?: string) {
  await page.route("**/test-host", (route) =>
    route.fulfill({
      contentType: "text/html",
      headers: csp ? { "Content-Security-Policy": csp } : {},
      body: `<!doctype html><meta name="viewport" content="width=device-width">${html}`,
    }),
  );
  return "/test-host";
}
const SCRIPT = '<script src="/selleragent/embed.js" defer></script>';
const STRICT_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; frame-src https://rozo.ai";

const bubble = (page: Page) =>
  page.getByRole("button", { name: "Chat", exact: true });
const panel = (page: Page) => page.getByRole("dialog", { name: "Chat" });
const fallbackClose = (page: Page) =>
  page.getByRole("button", { name: "Close chat" });
const chat = (page: Page) => page.frameLocator('iframe[title="Rozo chat"]');
/** Changes the page's address the way a single-page site does, without a load. */
const navigate = (page: Page, search: string) =>
  page.evaluate(
    (to) => history.pushState(null, "", location.pathname + to),
    search,
  );
/** The fallback link, read as it stands: nothing here clicks or hovers it first. */
const newTab = (page: Page) =>
  page.locator("a", { hasText: "Open chat in a new tab" });
const NEW_TAB = "https://rozo.ai/chat";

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
      '<script src="https://rozo.ai/seller/embed.js" defer></script>',
    );
    // The demo itself still runs its own same-site copy.
    await expect(page.locator("script[src]")).toHaveCount(1);
    await expect(page.locator("script[src]")).toHaveAttribute(
      "src",
      "/selleragent/embed.js",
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
      .toEqual({ x: 1280 - 420, y: 0, width: 420, height: 800 });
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
      "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation",
    );
    await expect(frame).toHaveAttribute("allow", "clipboard-write");
    await expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
  });

  // The browser is given these pages by the test; nothing is fetched from the real sites.
  for (const [url, entry] of [
    ["https://bitgifty.com/", "bitgifty.com"],
    ["https://WWW.BitGifty.com/shop", "www.bitgifty.com"],
    ["https://demo.rozo.ai/selleragent", "demo.rozo.ai"],
    [`https://demo.rozo.ai${PREVIEW_PATH}`, "bitgifty-preview"],
    [`https://demo.rozo.ai${PREVIEW_PATH}/`, "bitgifty-preview"],
    [`https://demo.rozo.ai${PREVIEW_PATH}/more`, "demo.rozo.ai"],
    [`https://bitgifty.com${PREVIEW_PATH}`, "bitgifty.com"],
    ["https://odd_host.example/", "unknown"],
    ["http://[::1]/", "unknown"],
  ])
    test(`${url} loads the frame entry ${entry}`, async ({ page }) => {
      const script = await page.request.get("/selleragent/embed.js");
      const body = await script.text();
      await page.route(new URL(url).origin + "/**", (route) =>
        route.request().url().endsWith("/embed.js")
          ? route.fulfill({ contentType: "text/javascript", body })
          : route.fulfill({
              contentType: "text/html",
              body: `<!doctype html>${SCRIPT}`,
            }),
      );
      await visit(page, { path: url });
      await bubble(page).click();
      await expect(page.locator("iframe")).toHaveAttribute(
        "src",
        FRAME_BASE + entry,
      );
      await expect(chat(page).getByLabel("Message")).toBeVisible();
    });

  // Search of the page, attributes of the script tag, and what the frame and chat link then carry.
  for (const [search, attribute, carried] of [
    ["?network=celo", "", "?network=celo"],
    ["?ref=abc&network=%63elo&email=x", "", "?network=celo"],
    ["", 'data-network="celo"', "?network=celo"],
    ["?network=base", 'data-network="celo"', "?network=celo"],
    ["", 'data-network="base"', ""],
    ["", 'data-network="Celo"', ""],
    ["?network=Celo", "", ""],
    ["?network=base&network=polygon", "", ""],
    ["?ref=abc", "", ""],
  ])
    test(`page "${search}" with tag "${attribute}" opens the chat with "${carried}"`, async ({
      page,
    }) => {
      const path = await hostPage(
        page,
        SCRIPT.replace("defer", `${attribute} defer`),
      );
      await page.route("**/test-host?*", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `<!doctype html>${SCRIPT.replace("defer", `${attribute} defer`)}`,
        }),
      );
      await page.route(FRAME_BASE + "*?*", (route) =>
        route.fulfill({ contentType: "text/html", body: fakeFrame(true) }),
      );
      const state = await visit(page, { path: path + search });
      expect(state.urls).toEqual([]); // the parameter alone requests nothing
      await bubble(page).click();
      await expect(chat(page).getByLabel("Message")).toBeVisible();
      expect(state.urls).toEqual([FRAME_URL + carried]);
      await expect(newTab(page)).toHaveAttribute(
        "href",
        NEW_TAB + carried,
      );
    });

  test("a page address with several networks including celo is refused", async ({
    page,
  }) => {
    const state = await visit(page, {
      path: "/selleragent?network=celo&network=base",
    });
    await bubble(page).click();
    await expect(page.getByText(/names more than one network/)).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Retry" })).toHaveCount(0);
    await expect(
      page.locator("a", { hasText: "Open chat in a new tab" }),
    ).toBeHidden();
    expect(state.urls).toEqual([]);
    await fallbackClose(page).click();
    await expect(panel(page)).toBeHidden();
    await bubble(page).click();
    await expect(page.getByText(/names more than one network/)).toBeVisible();
  });

  test.describe("after client-side navigation", () => {
    const CELO = "?network=celo";
    const reopen = async (page: Page) => {
      await chat(page).getByRole("button", { name: "Close" }).click();
      await expect(panel(page)).toBeHidden();
      await bubble(page).click();
    };
    test.beforeEach(async ({ page }) => {
      await page.route(FRAME_BASE + "*?*", (route) =>
        route.fulfill({ contentType: "text/html", body: fakeFrame(true) }),
      );
    });

    test("a page that becomes Celo before the first open is restricted", async ({
      page,
    }) => {
      const state = await visit(page);
      await navigate(page, CELO);
      await bubble(page).click();
      await expect(chat(page).getByLabel("Message")).toBeVisible();
      expect(state.urls).toEqual([FRAME_URL + CELO]);
      await expect(newTab(page)).toHaveAttribute(
        "href",
        NEW_TAB + CELO,
      );
    });

    test("an open chat is replaced in both directions, and kept when nothing changed", async ({
      page,
    }) => {
      const state = await visit(page);
      await bubble(page).click();
      await expect(chat(page).getByLabel("Message")).toBeVisible();
      await navigate(page, CELO);
      await reopen(page);
      await expect(page.locator("iframe")).toHaveCount(1);
      await expect(page.locator("iframe")).toHaveAttribute(
        "src",
        FRAME_URL + CELO,
      );
      await chat(page).getByLabel("Message").fill("still here");
      await navigate(page, CELO + "&page=2");
      await reopen(page);
      await expect(chat(page).getByLabel("Message")).toHaveValue("still here");
      await navigate(page, "?page=2");
      await reopen(page);
      await expect(page.locator("iframe")).toHaveCount(1);
      await expect(page.locator("iframe")).toHaveAttribute("src", FRAME_URL);
      await expect(chat(page).getByLabel("Message")).toHaveValue("");
      await expect(newTab(page)).toHaveAttribute(
        "href",
        NEW_TAB,
      );
      expect(state.urls).toEqual([FRAME_URL, FRAME_URL + CELO, FRAME_URL]);
    });

    test("data-network on the tag holds whatever the address becomes", async ({
      page,
    }) => {
      const path = await hostPage(
        page,
        SCRIPT.replace("defer", 'data-network="celo" defer'),
      );
      const state = await visit(page, { path });
      await bubble(page).click();
      await chat(page).getByLabel("Message").fill("still here");
      for (const search of ["?network=base", CELO + "&network=base", ""]) {
        await navigate(page, search);
        await reopen(page);
        await expect(chat(page).getByLabel("Message")).toHaveValue(
          "still here",
        );
        await expect(newTab(page)).toHaveAttribute(
        "href",
        NEW_TAB + CELO,
      );
      }
      expect(state.urls).toEqual([FRAME_URL + CELO]);
    });

    test("an address that becomes ambiguous is refused, and recovers", async ({
      page,
    }) => {
      const state = await visit(page);
      const refusal = page.getByText(/names more than one network/);
      await bubble(page).click();
      await expect(chat(page).getByLabel("Message")).toBeVisible();
      await navigate(page, CELO + "&network=base");
      await reopen(page);
      await expect(refusal).toBeVisible();
      await expect(page.locator("iframe")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Retry" })).toBeHidden();
      await navigate(page, CELO);
      await fallbackClose(page).click();
      await bubble(page).click();
      await expect(chat(page).getByLabel("Message")).toBeVisible();
      await expect(refusal).toBeHidden();
      expect(state.urls).toEqual([FRAME_URL, FRAME_URL + CELO]);
    });

    test("a chat left open is replaced in both directions", async ({
      page,
    }) => {
      const state = await visit(page);
      await bubble(page).click();
      await chat(page).getByLabel("Message").fill("still here");
      for (const [search, carried] of [
        [CELO, CELO],
        ["?page=2", ""],
      ]) {
        await navigate(page, search);
        await expect(page.locator("iframe")).toHaveAttribute(
          "src",
          FRAME_URL + carried,
        );
        await expect(page.locator("iframe")).toHaveCount(1);
        await expect(chat(page).getByLabel("Message")).toHaveValue("");
        await expect(newTab(page)).toHaveAttribute("href", NEW_TAB + carried);
        await expect(panel(page)).toBeVisible();
      }
      // An address change that leaves the restriction alone leaves the chat alone.
      await chat(page).getByLabel("Message").fill("kept");
      await navigate(page, "?page=3");
      await page.waitForTimeout(1_500);
      await expect(chat(page).getByLabel("Message")).toHaveValue("kept");
      expect(state.urls).toEqual([FRAME_URL, FRAME_URL + CELO, FRAME_URL]);
    });

    test("going back is followed at once, without waiting for the check", async ({
      page,
    }) => {
      await visit(page);
      await navigate(page, CELO);
      await bubble(page).click();
      await expect(chat(page).getByLabel("Message")).toBeVisible();
      const src = await page.evaluate(
        () =>
          new Promise((resolve) => {
            window.addEventListener("popstate", () =>
              resolve(
                [...document.querySelectorAll("div")]
                  .map((node) => node.shadowRoot?.querySelector("iframe"))
                  .find(Boolean)
                  ?.getAttribute("src"),
              ),
            );
            history.back();
          }),
      );
      expect(src).toBe(FRAME_URL);
    });

    test("a chat left open is removed when the address becomes ambiguous", async ({
      page,
    }) => {
      const state = await visit(page);
      const refusal = page.getByText(/names more than one network/);
      await bubble(page).click();
      await chat(page).getByLabel("Message").focus();
      await navigate(page, CELO + "&network=base");
      await expect(refusal).toBeVisible();
      await expect(page.locator("iframe")).toHaveCount(0);
      await expect(newTab(page)).toBeHidden();
      await expect(newTab(page)).not.toHaveAttribute("href");
      await expect(panel(page)).toBeFocused();
      await expect(fallbackClose(page)).toBeVisible();
      await navigate(page, CELO);
      await expect(chat(page).getByLabel("Message")).toBeVisible();
      await expect(refusal).toBeHidden();
      await expect(newTab(page)).toHaveAttribute("href", NEW_TAB + CELO);
      expect(state.urls).toEqual([FRAME_URL, FRAME_URL + CELO]);
    });

    test("Retry right after an address change loads one frame, for the new address", async ({
      page,
    }) => {
      const state = await visit(page, { ready: false });
      await bubble(page).click();
      await expect(chat(page).getByLabel("Message")).toBeVisible();
      await page
        .locator("button", { hasText: "Retry" })
        .evaluate((retry: HTMLButtonElement, search) => {
          history.pushState(null, "", location.pathname + search);
          retry.click();
        }, CELO);
      await expect(chat(page).getByLabel("Message")).toBeVisible();
      await expect(newTab(page)).toHaveAttribute("href", NEW_TAB + CELO);
      expect(state.urls).toEqual([FRAME_URL, FRAME_URL + CELO]);
    });

    test("the link is right from the start and before any use of it", async ({
      page,
    }) => {
      await visit(page, { path: "/selleragent" + CELO });
      await expect(newTab(page)).toHaveAttribute("href", NEW_TAB + CELO);
      // Same task as the address change, so no check has run in between.
      for (const type of ["mouseenter", "focus", "touchstart", "dragstart"]) {
        const hrefs = await newTab(page).evaluate(
          (link, [event, celo]) =>
            ["", celo, celo + "&network=base"].map((search) => {
              history.pushState(null, "", location.pathname + search);
              link.dispatchEvent(new Event(event));
              return link.getAttribute("href");
            }),
          [type, CELO],
        );
        expect(hrefs, type).toEqual([NEW_TAB, NEW_TAB + CELO, null]);
      }
    });

    test("on an ambiguous page the link has no address from the start", async ({
      page,
    }) => {
      await visit(page, { path: "/selleragent" + CELO + "&network=base" });
      await expect(newTab(page)).toHaveCount(1);
      await expect(newTab(page)).not.toHaveAttribute("href");
    });

    test("the address is checked only while the panel is open", async ({
      page,
    }) => {
      await page.addInitScript(() => {
        const running = new Set<unknown>();
        const { setInterval: set, clearInterval: clear } = window;
        Object.assign(window, {
          running,
          setInterval: (handler: () => void, ms: number) => {
            const id = set(handler, ms);
            if (ms === 1000) running.add(id);
            return id;
          },
          clearInterval: (id: number) => {
            running.delete(id);
            clear(id);
          },
        });
      });
      const running = () =>
        page.evaluate(
          () => (window as unknown as { running: Set<unknown> }).running.size,
        );
      await visit(page);
      expect(await running()).toBe(0);
      for (let i = 0; i < 2; i++) {
        await bubble(page).click();
        expect(await running()).toBe(1);
        await chat(page).getByRole("button", { name: "Close" }).click();
        await expect(panel(page)).toBeHidden();
        expect(await running()).toBe(0);
      }
    });
  });

  test("the BitGifty preview page is unlisted and loads its own entry", async ({
    page,
  }) => {
    const response = await page.request.get(PREVIEW_PATH);
    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers["x-robots-tag"]).toBe("noindex, nofollow");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["cache-control"]).toBe("no-store");
    expect(headers["content-security-policy"]).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; frame-src https://rozo.ai; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );

    const state = await visit(page, { path: PREVIEW_PATH });
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex,nofollow",
    );
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "BitGifty panel preview (internal acceptance)",
    );
    await bubble(page).click();
    await expect(chat(page).getByLabel("Message")).toBeVisible();
    expect(state.urls).toEqual([FRAME_BASE + "bitgifty-preview"]);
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

  test("Escape closes the panel only when focus is in the widget", async ({
    page,
  }) => {
    const path = await hostPage(page, `<input aria-label="Host">${SCRIPT}`);
    await visit(page, { path });
    await bubble(page).click();
    await expect(panel(page)).toBeFocused();
    await page.getByLabel("Host").focus();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeVisible();
    await panel(page).focus();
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

  test("including the script twice draws one widget and one frame", async ({
    page,
  }) => {
    const path = await hostPage(page, SCRIPT + SCRIPT);
    const state = await visit(page, { path });
    await expect(bubble(page)).toHaveCount(1);
    await bubble(page).click();
    await expect(chat(page).getByLabel("Message")).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(1);
    expect(state.loads).toBe(1);
  });

  // The page can always hide <html> or <body>, and the widget with it. What the shadow boundary
  // guarantees is that rules matching the widget's own element or its contents have no effect.
  test("page styles do not reach the widget", async ({ page }) => {
    const path = await hostPage(
      page,
      `<style>
* { display: none !important; opacity: 0 !important; --rozo-agent-top: 300px !important; --top: 300px !important }
html, body { display: block !important; opacity: 1 !important }
div, button, iframe { transform: scale(.1) !important; width: 5px !important }
</style>${SCRIPT}`,
    );
    await visit(page, { path });
    await expect
      .poll(() => bubble(page).boundingBox())
      .toEqual({ x: 1200, y: 720, width: 60, height: 60 });
    await bubble(page).click();
    await expect
      .poll(() => panel(page).boundingBox())
      .toEqual({ x: 860, y: 0, width: 420, height: 800 });
  });

  test("works on a page whose CSP forbids inline styles", async ({ page }) => {
    const path = await hostPage(page, SCRIPT, STRICT_CSP);
    await visit(page, { path });
    await expect(bubble(page)).toBeVisible();
    await expect(page.locator('[role="dialog"]')).toBeHidden();
    await expect
      .poll(() => bubble(page).boundingBox())
      .toEqual({ x: 1200, y: 720, width: 60, height: 60 });
    await bubble(page).click();
    await expect(chat(page).getByLabel("Message")).toBeVisible();
    await expect
      .poll(() => panel(page).boundingBox())
      .toEqual({ x: 860, y: 0, width: 420, height: 800 });
  });

  for (const csp of [undefined, STRICT_CSP])
    test(`without constructed stylesheets, ${csp ? "a strict CSP means no widget" : "a style element is used"}`, async ({
      page,
    }) => {
      await page.addInitScript(() => {
        delete (ShadowRoot.prototype as Partial<ShadowRoot>)
          .adoptedStyleSheets;
      });
      const path = await hostPage(page, SCRIPT, csp);
      await visit(page, { path });
      if (csp) {
        await expect(page.locator("button")).toHaveCount(0);
        await expect(page.locator('[role="dialog"]')).toHaveCount(0);
      } else {
        await bubble(page).click();
        await expect
          .poll(() => panel(page).boundingBox())
          .toEqual({ x: 860, y: 0, width: 420, height: 800 });
      }
    });
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the panel is full screen and always has the loader's close control", async ({
    page,
  }) => {
    await visit(page);
    await bubble(page).click();
    await expect(page.locator("[data-ready]")).toHaveCount(1);
    await expect
      .poll(() => panel(page).boundingBox())
      .toEqual({ x: 0, y: 0, width: 390, height: 844 });
    // The bar sits above the frame, so it cannot cover the frame's own controls.
    expect(await page.locator("iframe").boundingBox()).toEqual({
      x: 0,
      y: 36,
      width: 390,
      height: 808,
    });
    await fallbackClose(page).click();
    await expect(panel(page)).toBeHidden();
    await expect(bubble(page)).toBeFocused();
  });

  test("focus stays in the full-screen panel and the page is restored on close", async ({
    page,
  }) => {
    const path = await hostPage(
      page,
      `<button id="behind">Behind</button><div id="already" inert></div>${SCRIPT}`,
    );
    await visit(page, { path });
    await bubble(page).click();
    await expect(chat(page).getByLabel("Message")).toBeVisible();
    const behind = page.locator("#behind");
    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press("Tab");
      await expect(behind).not.toBeFocused();
    }
    await behind.evaluate((node) => node.focus());
    await expect(behind).not.toBeFocused();
    // Without inert (older browsers, or a node added later) focus is sent back.
    await page.evaluate(() => {
      const late = document.createElement("button");
      late.id = "late";
      document.body.append(late);
      late.focus();
    });
    await expect(page.locator("#late")).not.toBeFocused();
    await expect(panel(page)).toBeFocused();

    await fallbackClose(page).click();
    await expect(behind).not.toHaveAttribute("inert");
    await expect(page.locator("#already")).toHaveAttribute("inert");
    await behind.focus();
    await expect(behind).toBeFocused();
  });

  test("scroll styles come back exactly, unless the page changed them", async ({
    page,
  }) => {
    await visit(page);
    const styles = () =>
      page.evaluate(() =>
        [document.documentElement, document.body].map((node) =>
          ["overflow-x", "overflow-y"].map((name) =>
            `${node.style.getPropertyValue(name)} ${node.style.getPropertyPriority(name)}`.trim(),
          ),
        ),
      );
    await page.evaluate(() => {
      document.documentElement.style.setProperty(
        "overflow-y",
        "scroll",
        "important",
      );
      document.body.style.setProperty("overflow-x", "clip");
    });
    const before = await styles();
    expect(before).toEqual([
      ["", "scroll important"],
      ["clip", ""],
    ]);
    const locked = ["hidden important", "hidden important"];
    await bubble(page).click();
    expect(await styles()).toEqual([locked, locked]);
    await fallbackClose(page).click();
    expect(await styles()).toEqual(before);

    await bubble(page).click();
    await page.evaluate(() =>
      document.body.style.setProperty("overflow-y", "auto"),
    );
    await fallbackClose(page).click();
    expect(await styles()).toEqual([before[0], ["clip", "auto"]]);

    const inline = () => page.evaluate(() => document.body.style.overflow);
    await page.evaluate(() => {
      document.body.style.cssText = "--x: auto; overflow: var(--x)";
    });
    await bubble(page).click();
    expect(await inline()).toBe("hidden");
    await fallbackClose(page).click();
    expect(await inline()).toBe("var(--x)");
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
    await resize(790, 0); // smaller than any keyboard: a browser toolbar
    await expect
      .poll(() => panel(page).boundingBox())
      .toEqual({ x: 0, y: 0, width: 390, height: 790 });
    await resize(844, 0);
    await expect
      .poll(() => panel(page).boundingBox())
      .toEqual({ x: 0, y: 0, width: 390, height: 844 });
  });
});
