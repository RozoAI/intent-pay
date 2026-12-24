// Internal acceptance page. Keep it unlinked: embed.js gives this exact path its own frame entry.
export function GET() {
  return new Response(page, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; frame-src https://rozo.ai; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    },
  })
}

const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<title>BitGifty panel preview (internal acceptance)</title>
<style>
body{margin:0;padding:48px 24px;background:#f7f8fc;color:#11172d;font:16px/1.45 system-ui,sans-serif}
h1{margin:0 0 12px;font-size:28px;line-height:1.2}
p{margin:0}
</style>
<main>
  <h1>BitGifty panel preview (internal acceptance)</h1>
  <p>This page is for ROZO's internal testing of the BitGifty Seller Agent panel.</p>
</main>
<script src="/selleragent/embed.js" defer></script>
</html>`
