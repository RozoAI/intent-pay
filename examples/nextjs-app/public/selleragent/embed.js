// Rozo chat widget: <script src="https://demo.rozo.ai/selleragent/embed.js" defer></script>
// Draws a chat button and, on the first click, a cross-origin frame with the chat. It reads nothing
// from the page, stores nothing, takes no configuration and sends nothing to the frame.
(() => {
  "use strict";
  const FRAME_ORIGIN = "https://rozo.ai";
  const FRAME_URL = FRAME_ORIGIN + "/agent-embed";
  const CHAT_URL = FRAME_ORIGIN + "/chat";
  const READY_TIMEOUT_MS = 10000;
  // Shrinkage of the visual viewport beyond this is a soft keyboard, not a browser toolbar.
  const KEYBOARD_MIN_PX = 120;

  const LOADED = Symbol.for("rozo.agent-chat.loaded");
  if (window[LOADED]) return;
  window[LOADED] = true;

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
.panel{top:16px;right:16px;bottom:16px;width:420px;overflow:hidden;border-radius:20px;background:#fff;box-shadow:0 20px 80px #19214b4d;outline:none}
.panel.closed{visibility:hidden;pointer-events:none}
iframe{display:block;width:100%;height:100%;border:0}
.close{position:absolute;z-index:2;top:calc(10px + var(--top,0px));right:calc(10px + var(--right,0px));width:40px;height:40px;padding:0;border-radius:50%;color:#11172d;background:#eef0f7;font-size:24px;line-height:40px;text-align:center}
.notice{position:absolute;z-index:1;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;background:#fff;color:#11172d;font:16px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center}
.notice p{margin:0}
.notice button{padding:12px 22px;border-radius:22px;color:#fff;background:#433bd1}
.notice a{color:#433bd1;text-underline-offset:3px}
@media (max-width:639.98px){
.panel{--top:env(safe-area-inset-top,0px);--right:env(safe-area-inset-right,0px);top:0;right:0;bottom:auto;left:0;width:100%;height:100vh;height:100dvh;border-radius:0;box-shadow:none;padding:var(--top) var(--right) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)}
.panel.keyboard{padding-bottom:0}
}
@media (prefers-reduced-motion:no-preference){
.panel:not(.closed){animation:open .18s ease-out}
.bubble{transition:transform .15s}
.bubble:hover{transform:translateY(-2px)}
@keyframes open{from{opacity:0;transform:translateY(12px)}}
}`;

  const narrow = window.matchMedia("(max-width:639.98px)");
  const viewport = window.visualViewport;
  let bubble, panel, closeButton, notice, root, frame, timer, unlockScroll;
  let open = false;
  let ready = false;

  function el(tag, attributes, ...children) {
    const node = document.createElement(tag);
    for (const name in attributes) node.setAttribute(name, attributes[name]);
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
    clearTimeout(timer);
    if (frame) frame.remove();
    ready = false;
    notice.hidden = true;
    closeButton.hidden = false;
    frame = el("iframe", {
      title: "Rozo chat",
      sandbox:
        "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox",
      allow: "clipboard-write",
      referrerpolicy: "no-referrer",
      src: FRAME_URL,
    });
    panel.prepend(frame);
    timer = setTimeout(() => {
      notice.hidden = false;
    }, READY_TIMEOUT_MS);
  }

  function markReady() {
    clearTimeout(timer);
    ready = true;
    const focused = root.activeElement;
    const losesFocus = focused === closeButton || notice.contains(focused);
    notice.hidden = true;
    closeButton.hidden = true;
    if (losesFocus && open) panel.focus({ preventScroll: true });
  }

  function lockScroll() {
    const { scrollX, scrollY } = window;
    const saved = [document.documentElement, document.body].map(({ style }) => {
      const value = style.getPropertyValue("overflow");
      const priority = style.getPropertyPriority("overflow");
      style.setProperty("overflow", "hidden", "important");
      return () => {
        if (value) style.setProperty("overflow", value, priority);
        else style.removeProperty("overflow");
      };
    });
    return () => {
      saved.forEach((restore) => restore());
      // Focusing a field in the frame can scroll the page underneath on iOS.
      if (window.scrollX !== scrollX || window.scrollY !== scrollY)
        window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
    };
  }

  // Scroll lock and keyboard tracking apply only while the panel is open full screen.
  function layout() {
    const fullScreen = open && narrow.matches;
    if (fullScreen && !unlockScroll) unlockScroll = lockScroll();
    if (!fullScreen && unlockScroll) {
      unlockScroll();
      unlockScroll = undefined;
    }
    const keyboard =
      fullScreen &&
      !!viewport &&
      Math.abs(viewport.scale - 1) < 0.05 &&
      document.documentElement.clientHeight - viewport.height > KEYBOARD_MIN_PX;
    panel.classList.toggle("keyboard", keyboard);
    panel.style.top = keyboard ? viewport.offsetTop + "px" : "";
    panel.style.height = keyboard ? viewport.height + "px" : "";
  }

  function show() {
    if (open) return;
    open = true;
    if (!frame) loadFrame();
    panel.classList.remove("closed");
    bubble.hidden = true;
    bubble.setAttribute("aria-expanded", "true");
    layout();
    panel.focus({ preventScroll: true });
  }

  function hide() {
    if (!open) return;
    open = false;
    panel.classList.add("closed");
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

  function start() {
    const style = el("style", {}, CSS);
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
    const retry = el("button", { type: "button" }, "Retry");
    notice = el(
      "div",
      { class: "notice", role: "alert", hidden: "" },
      el("p", {}, "Chat failed to load."),
      retry,
      el(
        "a",
        { href: CHAT_URL, target: "_blank", rel: "noopener" },
        "Open chat in a new tab",
      ),
    );
    panel = el(
      "div",
      {
        class: "panel closed",
        role: "dialog",
        "aria-label": "Chat",
        tabindex: "-1",
      },
      notice,
      closeButton,
    );

    bubble.addEventListener("click", show);
    closeButton.addEventListener("click", hide);
    retry.addEventListener("click", () => {
      loadFrame();
      panel.focus({ preventScroll: true });
    });
    window.addEventListener("message", onMessage);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !event.defaultPrevented) hide();
    });
    window.addEventListener("resize", layout);
    if (viewport) {
      viewport.addEventListener("resize", layout);
      viewport.addEventListener("scroll", layout);
    }

    const host = document.createElement("div");
    root = host.attachShadow({ mode: "open" });
    root.append(style, bubble, panel);
    document.body.append(host);
  }

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
