// Rozo chat widget: <script src="https://demo.rozo.ai/selleragent/embed.js" defer></script>
// Draws a chat button and, on the first click, a cross-origin frame with the chat.
//
// Reads: the page's host name and path (to pick the frame's address), the page's "network" query
// parameter and this script tag's data-network attribute (only to see whether they are "celo"),
// viewport size, scroll position, focus events and, while full screen, the inline overflow and inert
// state it is about to change. No page text, form values, cookies, storage, other query parameters
// or configuration globals.
// Writes: its own element at the end of <body>; one global Symbol, so a second include does nothing;
// and, only while the panel is full screen, inline overflow-x/overflow-y on <html> and <body> and
// `inert` on the other children of <body>. Those are undone on close.
// Network: the frame is its only request, and the "new tab" link its only navigation; both are sent
// without a Referer. It listens for the frame's messages and sends none.
(() => {
  "use strict";
  const FRAME_ORIGIN = "https://rozo.ai";
  // The only origins that may be told about the network restriction.
  const OWN_ORIGINS = [FRAME_ORIGIN];
  // Read now: document.currentScript is only set while the script first runs.
  const TAG_NETWORK =
    document.currentScript?.getAttribute("data-network") ?? "";
  const FRAME_URL = FRAME_ORIGIN + "/agent-embed/h/" + frameEntry();
  const CHAT_URL = FRAME_ORIGIN + "/chat";
  const READY_TIMEOUT_MS = 10000;
  const ADDRESS_CHECK_MS = 250;
  const LOADED = Symbol.for("rozo.agent-chat.loaded");
  if (window[LOADED]) return;
  window[LOADED] = true;

  // Each site has its own frame address, which only that site may embed. An address rozo.ai does not
  // know is a 404, and the panel then shows its "failed to load" notice.
  function frameEntry() {
    const name = location.hostname.toLowerCase();
    if (
      ["demo.rozo.ai", "localhost", "127.0.0.1"].includes(name) &&
      /^\/selleragent\/bitgifty-preview\/?$/.test(location.pathname)
    )
      return "bitgifty-preview";
    const valid =
      name.length <= 253 && /^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(name);
    return valid ? name : "unknown";
  }

  // A page can put anything in the place of a browser global ("var URL", "function scrollTo"). What
  // goes through one is tried here, so that a failure costs that one feature and not the widget.
  function attempt(task) {
    try {
      return task();
    } catch (_error) {
      return undefined;
    }
  }

  function listen(globalName, type, handler) {
    attempt(() => window[globalName].addEventListener(type, handler));
  }

  // The page's "network" values, as URLSearchParams.getAll reads them, without that global.
  function networkValues() {
    const decode = (text = "") => {
      const spaced = text.replace(/\+/g, " ");
      // Malformed escapes: neither "network" nor "celo", whatever they are read as.
      return attempt(() => decodeURIComponent(spaced)) ?? spaced;
    };
    return location.search
      .slice(1)
      .split("&")
      .map((pair) => /^([^=]*)=?(.*)$/s.exec(pair))
      .filter(([, name]) => decode(name) === "network")
      .map(([, , value]) => decode(value));
  }

  // Exactly one network=celo restricts. Repeated values that include celo are ambiguous and refused.
  // Anything else is ignored, as before. Keep in step with rozo-landing lib/network-restriction.ts.
  function parseNetworkRestriction(values) {
    if (!values.includes("celo")) return { kind: "none" };
    if (values.length > 1) return { kind: "ambiguous" };
    return { kind: "restricted", network: "celo", chainId: 42220 };
  }

  // Read again by sync(), never kept: a single-page site changes its address without loading this
  // script again. data-network="celo" on the script tag holds whatever the address says.
  function currentRestriction() {
    const fromTag = parseNetworkRestriction([TAG_NETWORK]);
    return fromTag.kind === "restricted"
      ? fromTag
      : parseNetworkRestriction(networkValues());
  }

  // The address to open for the page as it is now, or null when the page's networks are ambiguous.
  function currentAddress(address) {
    const restriction = currentRestriction();
    if (restriction.kind === "ambiguous") return null;
    if (restriction.kind === "none") return address;
    // A link parses addresses as URL does, without that global. Ours have no query of their own.
    const url = document.createElement("a");
    url.href = address;
    if (!OWN_ORIGINS.includes(url.origin)) return address;
    url.search = "network=" + restriction.network;
    return url.href;
  }

  const CSS = `
:host{all:initial!important}
*{box-sizing:border-box}
[hidden]{display:none!important}
button,a{font:600 15px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;cursor:pointer}
button{margin:0;border:0}
button:focus-visible,a:focus-visible{outline:3px solid #809aff;outline-offset:3px}
.bubble,.panel{position:fixed;z-index:2147483647}
.bubble{right:calc(20px + env(safe-area-inset-right,0px));bottom:calc(20px + env(safe-area-inset-bottom,0px));width:60px;height:60px;padding:0;border-radius:50%;color:#fff;background:linear-gradient(140deg,#7484ff,#3524ba);box-shadow:0 8px 28px #332cd442}
.bubble svg{display:block;width:30px;height:30px;margin:auto}
.panel{--rozo-agent-top:0px;--rozo-agent-height:100vh;--rozo-agent-covered:0px;display:flex;flex-direction:column;top:0;right:0;bottom:0;width:420px;overflow:hidden;border-radius:0;background:#fff;box-shadow:0 20px 80px #19214b4d;outline:none}
@supports (height:100dvh){.panel{--rozo-agent-height:100dvh}}
.panel[hidden]{display:flex!important;visibility:hidden;pointer-events:none}
iframe{display:block;flex:1 1 0;width:100%;min-height:0;border:0}
.bar{position:absolute;z-index:2;top:10px;right:10px}
.panel[data-ready] .bar{display:none}
.close{display:block;width:40px;height:40px;padding:0;border-radius:50%;color:#11172d;background:#eef0f7;font-size:24px;line-height:40px;text-align:center}
.notice{position:absolute;z-index:1;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;background:#fff;color:#11172d;font:16px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center}
.notice p{margin:0}
.notice button{padding:12px 22px;border-radius:22px;color:#fff;background:#433bd1}
.notice a{color:#433bd1;text-underline-offset:3px}
@media (max-width:639.98px){
.panel{top:var(--rozo-agent-top);right:0;bottom:auto;left:0;width:100%;height:var(--rozo-agent-height);border-radius:0;box-shadow:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) max(0px,env(safe-area-inset-bottom,0px) - var(--rozo-agent-covered)) env(safe-area-inset-left,0px)}
.bar,.panel[data-ready] .bar{position:relative;top:auto;right:auto;display:flex;flex:none;justify-content:flex-end;height:36px;background:#fff}
.close{width:48px;height:36px;border-radius:0;background:none;line-height:36px}
.close:focus-visible{outline-offset:-3px}
}
@media (prefers-reduced-motion:no-preference){
.panel:not([hidden]){animation:rozo-agent-open .18s ease-out}
.bubble{transition:transform .15s}
.bubble:hover{transform:translateY(-2px)}
@keyframes rozo-agent-open{from{opacity:0;transform:translateY(12px)}}
}`;

  const narrow = attempt(() => window.matchMedia("(max-width:639.98px)"));
  let host, root, bubble, panel, closeButton, viewportStyle;
  let notice, noticeText, retry, link;
  let frame, timer, addressTimer, releasePage;
  // What the panel was last loaded with: a frame address, null when refused, undefined before that.
  let loaded;
  let open = false;
  let ready = false;

  function el(tag, attributes, ...children) {
    const node = document.createElement(tag);
    // Own names only: a page may have extended Object.prototype.
    for (const name of Object.keys(attributes))
      node.setAttribute(name, attributes[name]);
    node.append(...children);
    return node;
  }

  function icon() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const path = document.createElementNS(ns, "path");
    svg.setAttribute("viewBox", "0 0 32 32");
    svg.setAttribute("aria-hidden", "true");
    path.setAttribute("fill", "currentColor");
    path.setAttribute(
      "d",
      "M16 3C8 3 2 8.3 2 15c0 4.1 2 7.3 5.4 9.5L6 30l7.7-3.3 2.3.2c8 0 14-5.2 14-11.9S24 3 16 3Z",
    );
    svg.append(path);
    return svg;
  }

  // A new element rather than a new src: it adds no history entry, and late messages from the
  // previous document no longer match frame.contentWindow.
  function loadFrame() {
    attempt(() => clearTimeout(timer));
    if (frame) frame.remove();
    frame = undefined;
    ready = false;
    panel.removeAttribute("data-ready");
    const src = currentAddress(FRAME_URL);
    loaded = src;
    // Refused: the panel shows the notice at once and no chat is loaded.
    const refused = src === null;
    noticeText.textContent = refused
      ? "This link names more than one network. Open a link with a single network."
      : "Chat failed to load.";
    retry.hidden = link.hidden = refused;
    notice.hidden = !refused;
    if (refused) return;
    frame = el("iframe", {
      title: "Rozo chat",
      sandbox:
        "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox " +
        // Lets a tap in the chat open a wallet app on phones.
        "allow-top-navigation-by-user-activation",
      allow: "clipboard-write",
      referrerpolicy: "no-referrer",
      src,
    });
    panel.insertBefore(frame, notice);
    timer = attempt(() =>
      setTimeout(() => {
        notice.hidden = false;
      }, READY_TIMEOUT_MS),
    );
  }

  // Brings the link, and the chat while the panel is open, in line with the page's current address.
  // A chat opened under another restriction is replaced, not reused.
  function sync() {
    const href = currentAddress(CHAT_URL);
    if (href === null) link.removeAttribute("href");
    else if (link.getAttribute("href") !== href) link.href = href;
    if (!open || loaded === currentAddress(FRAME_URL)) return;
    const hadFocus = root.activeElement;
    loadFrame();
    if (hadFocus) focusPanel(); // it may have been in the frame just removed
  }

  function markReady() {
    attempt(() => clearTimeout(timer));
    ready = true;
    const focused = root.activeElement;
    notice.hidden = true;
    panel.setAttribute("data-ready", "");
    // The focused control may just have disappeared.
    if (open && focused && !focused.getClientRects().length) focusPanel();
  }

  function focusPanel() {
    panel.focus({ preventScroll: true });
  }

  // Returns a function that puts back each value, unless the page has changed it in the meantime.
  function lockScroll() {
    const { scrollX, scrollY } = window;
    const properties = ["overflow-x", "overflow-y"];
    const read = (style, name) => [
      style.getPropertyValue(name),
      style.getPropertyPriority(name),
    ];
    const write = (style, name, [value, priority]) =>
      value
        ? style.setProperty(name, value, priority)
        : style.removeProperty(name);
    const isOurs = (style, name) =>
      read(style, name).join() === "hidden,important";
    const restores = [document.documentElement, document.body].map(
      ({ style }) => {
        const shorthand = read(style, "overflow");
        const saved = properties.map((name) => read(style, name));
        for (const name of properties)
          style.setProperty(name, "hidden", "important");
        return () => {
          const ours = properties.map((name) => isOurs(style, name));
          properties.forEach((name, index) => {
            if (ours[index]) write(style, name, saved[index]);
          });
          // "overflow: var(--x)" can only be read, and put back, as the shorthand.
          if (shorthand[0] && !saved[0][0] && ours.every(Boolean))
            write(style, "overflow", shorthand);
        };
      },
    );
    return () => {
      restores.forEach((restore) => restore());
      // Focusing a field in the frame can scroll the page underneath on iOS.
      if (window.scrollX !== scrollX || window.scrollY !== scrollY)
        attempt(() =>
          window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" }),
        );
    };
  }

  // Browsers without `inert` rely on this alone; elsewhere it covers nodes added while open.
  let refocusing = false;
  function keepFocus(event) {
    if (refocusing || event.target === host) return;
    refocusing = true;
    focusPanel();
    refocusing = false;
  }

  function holdPage() {
    const unlockScroll = lockScroll();
    const inerted = [...document.body.children].filter(
      (node) => node !== host && node.inert === false,
    );
    for (const node of inerted) node.inert = true;
    document.addEventListener("focusin", keepFocus);
    return () => {
      document.removeEventListener("focusin", keepFocus);
      for (const node of inerted) node.inert = false;
      unlockScroll();
    };
  }

  // The page is held, and the visual viewport followed, only while the panel is open full screen.
  function layout() {
    const fullScreen = Boolean(open && narrow?.matches);
    if (fullScreen && !releasePage) {
      releasePage = holdPage();
      panel.setAttribute("aria-modal", "true");
    }
    if (!fullScreen && releasePage) {
      releasePage();
      releasePage = undefined;
      panel.removeAttribute("aria-modal");
    }
    const set = (name, value) =>
      fullScreen
        ? viewportStyle.setProperty("--rozo-agent-" + name, value + "px")
        : viewportStyle.removeProperty("--rozo-agent-" + name);
    attempt(() => {
      const { offsetTop, height } = window.visualViewport;
      const covered = window.innerHeight - offsetTop - height;
      if (![offsetTop, height, covered].every(Number.isFinite)) return;
      set("top", offsetTop);
      set("height", height);
      // What the keyboard covers already includes the bottom safe area.
      set("covered", Math.max(0, covered));
    });
  }

  function show() {
    if (open) return;
    open = true;
    sync();
    // For browsers without the Navigation API, where pushState sends no event. See start().
    addressTimer = attempt(() => setInterval(sync, ADDRESS_CHECK_MS));
    panel.hidden = false;
    bubble.hidden = true;
    bubble.setAttribute("aria-expanded", "true");
    layout();
    focusPanel();
  }

  function hide() {
    if (!open) return;
    open = false;
    attempt(() => clearInterval(addressTimer));
    panel.hidden = true;
    bubble.hidden = false;
    bubble.setAttribute("aria-expanded", "false");
    layout();
    bubble.focus({ preventScroll: true });
  }

  function onMessage(event) {
    if (event.origin !== FRAME_ORIGIN) return;
    if (!frame || event.source !== frame.contentWindow) return;
    if (!event.data || typeof event.data.type !== "string") return;
    const { type } = event.data;
    if (type === "rozo-agent:ready") {
      if (!ready) markReady();
    } else if (type === "rozo-agent:close" || type === "rozo-agent:minimize") {
      hide();
    }
  }

  // A constructed sheet is not subject to the page's style-src; a <style> element is, and has no
  // sheet when it is blocked. Returns undefined when neither works.
  function applyStyles() {
    if ("adoptedStyleSheets" in root) {
      try {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(CSS);
        root.adoptedStyleSheets = [sheet];
        return sheet;
      } catch (_error) {
        // Fall through to the <style> element.
      }
    }
    const style = el("style", {}, CSS);
    root.append(style);
    return style.sheet || undefined;
  }

  function start() {
    host = document.createElement("div");
    root = host.attachShadow({ mode: "open" });
    document.body.append(host);
    const sheet = applyStyles();
    if (!sheet) {
      host.remove();
      return;
    }
    const last = sheet.cssRules.length;
    sheet.insertRule(".panel{}", last);
    viewportStyle = sheet.cssRules[last].style;

    bubble = el(
      "button",
      {
        class: "bubble",
        type: "button",
        "aria-label": "Chat",
        "aria-haspopup": "dialog",
        "aria-expanded": "false",
      },
      icon(),
    );
    closeButton = el(
      "button",
      { class: "close", type: "button", "aria-label": "Close chat" },
      "\u00d7",
    );
    retry = el("button", { type: "button" }, "Retry");
    noticeText = el("p", {});
    link = el(
      "a",
      {
        target: "_blank",
        // The page's address must not reach rozo.ai, whatever the page's own Referrer-Policy is.
        rel: "noopener noreferrer",
        referrerpolicy: "no-referrer",
      }, // sync() sets the href
      "Open chat in a new tab",
    );
    notice = el(
      "div",
      { class: "notice", role: "alert", hidden: "" },
      noticeText,
      retry,
      link,
    );
    panel = el(
      "div",
      {
        class: "panel",
        hidden: "",
        role: "dialog",
        "aria-label": "Chat",
        tabindex: "-1",
      },
      el("div", { class: "bar" }, closeButton),
      notice,
    );

    bubble.addEventListener("click", show);
    closeButton.addEventListener("click", hide);
    retry.addEventListener("click", () => {
      loadFrame();
      sync(); // the link only: the frame was just loaded for the current address
      focusPanel();
    });
    // Between two checks the link is brought up to date before it can be opened, copied or dragged.
    for (const type of [
      "mouseenter",
      "focus",
      "pointerdown",
      "touchstart",
      "dragstart",
      "contextmenu",
      "click",
      "auxclick",
    ])
      link.addEventListener(type, sync, { passive: true });
    // Sent as soon as the address has changed, for pushState and replaceState too. The timer in
    // show() covers browsers and pages where this registers nothing.
    listen("navigation", "currententrychange", sync);
    listen("window", "popstate", sync);
    listen("window", "hashchange", sync);
    listen("window", "message", onMessage);
    // On the shadow root, so only keys pressed inside the widget arrive here.
    root.addEventListener("keydown", (event) => {
      if (event.key === "Escape") hide();
    });
    listen("window", "resize", layout);
    listen("visualViewport", "resize", layout);
    listen("visualViewport", "scroll", layout);

    root.append(bubble, panel);
    sync();
  }

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
