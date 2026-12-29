# Seller Agent integration

Seller Agent is a chat panel your customers open from a bubble on your own site.

## Add it

Put this line before `</body>`:

```html
<script src="https://rozo.ai/seller/embed.js" defer></script>
```

There is no npm package to install, no API key and no backend change.

## Enable your domain

The panel is matched to your site by the host name of the page. ROZO must enable your domain first.

Until then the bubble still appears, but no chat loads when it is clicked. After a short wait the panel shows "Chat failed to load." with a **Retry** button and an **Open chat in a new tab** link.

## Content-Security-Policy

If your site sends a Content-Security-Policy, allow `https://rozo.ai` in both directives, next to the sources you already list:

```text
script-src https://rozo.ai; frame-src https://rozo.ai
```

If your policy sets `script-src-elem`, add the source there too. If it uses `'strict-dynamic'`, give the script tag the same nonce as your other scripts; a listed source alone is not enough in that mode. The bubble's styles are applied without inline `<style>` in current browsers, so `style-src` normally needs no change.

## What the script does on your page

- Adds one element at the end of `<body>`, with the bubble and the panel inside a shadow root.
- Loads the chat in an iframe served from `rozo.ai`, on the first click and not before.
- Reads the page's host name and path to choose the iframe address, and checks whether the page's `network` query parameter is `celo` (see below). It does not read your site's cookies, storage, page text or form values, and passes on no other query parameter.
- On narrow screens the open panel fills the screen. The script then blocks scrolling and interaction with the page behind it, and restores both when the panel closes.

The script relies on standard browser built-ins (`URL`, `URLSearchParams`, timers, `matchMedia`), and a page that replaces those is not supported; a page-defined global named `navigation` is tolerated.

## Celo only

Open your page with `?network=celo`, or add `data-network="celo"` to the script tag to do it on every page:

```html
<script
  src="https://rozo.ai/seller/embed.js"
  data-network="celo"
  defer
></script>
```

The chat address then carries `network=celo`, which asks the chat to offer Celo only. A single-page site can change its address without a reload: a chat opened under the other setting is then replaced by a new one. This happens at once in browsers with the Navigation API, and within about 250 ms in others, where an open panel checks the address on a timer. The script only passes the setting on; the chat page and the ROZO server enforce it. `data-network="celo"` always applies, whatever the page address says. It never adds a payment option. Any other single value is ignored. If the page address repeats `network` and one of the values is `celo`, the panel shows a message and loads no chat.

## Remove it

Delete the line.

## Example

- Live demo: https://demo.rozo.ai/selleragent
- Source of this example: [`route.ts`](./route.ts). The demo loads its own same-site copy of the script; on your site, use the line above.
