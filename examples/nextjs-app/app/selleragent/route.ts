// A standalone cover keeps the SDK playground and its wallet providers out of the preview.
export function GET() {
  return new Response(cover, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; frame-src https://rozo.ai; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    },
  });
}

const cover = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Seller agent. For chats.</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f7f8fc;color:#11172d;font:16px/1.45 system-ui,sans-serif}
main{min-height:100dvh;display:grid;place-content:center;justify-items:center;gap:clamp(32px,6vh,72px);padding:0 0 7vh;background:radial-gradient(ellipse at 50% 25%,#e4ebff,transparent 60%)}
h1{font-size:clamp(42px,10vw,116px);letter-spacing:-.046em;line-height:1;margin:0;text-align:center;font-weight:650}
h1 span{color:#5465e9}
.art{display:flex;align-items:center;gap:5px;transform:rotate(-10deg);padding-bottom:8px}
.art i{width:clamp(24px,6vw,53px);aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 30% 22%,#dce8ff,#8ba3ff 29%,#5147e6 69%,#aaaaff);box-shadow:0 14px 15px -8px #555bed4d}
.art i:nth-child(2){transform:translateY(-35%)}
code{max-width:calc(100vw - 40px);padding:12px 16px;border-radius:12px;background:#fff;color:#525870;font:13px/1.5 ui-monospace,Menlo,monospace;text-align:center;overflow-wrap:anywhere}
</style>
<main>
  <div class="art" aria-hidden="true"><i></i><i></i><i></i></div>
  <h1>Seller agent.<br><span>For chats.</span></h1>
  <code>&lt;script src="https://demo.rozo.ai/selleragent/embed.js" defer&gt;&lt;/script&gt;</code>
</main>
<script src="/selleragent/embed.js" defer></script>
</html>`;
