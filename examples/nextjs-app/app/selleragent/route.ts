// A standalone cover keeps the SDK playground and its wallet providers out of the preview.
export function GET() {
  return new Response(cover, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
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
details{position:fixed;right:max(20px,env(safe-area-inset-right));bottom:max(20px,env(safe-area-inset-bottom))}
summary{display:grid;place-items:center;list-style:none;cursor:pointer;color:#433bd1;background:linear-gradient(140deg,#7484ff,#3524ba);width:68px;height:68px;border-radius:50%;box-shadow:0 8px 28px #332cd442}
summary::-webkit-details-marker{display:none}
summary:hover{transform:translateY(-3px)}
svg{width:34px}
section{position:absolute;right:0;bottom:82px;width:min(324px,calc(100vw - 40px));max-height:calc(100dvh - 136px);overflow:auto;background:white;padding:22px;border-radius:20px;box-shadow:0 12px 64px #19214b26}
p{margin:8px 0 18px;color:#525870}
a{display:block;background:#433bd1;color:white;text-decoration:none;text-align:center;padding:12px;border-radius:28px;font-weight:600}
:focus-visible{outline:3px solid #4353e5;outline-offset:4px}
</style>
<main>
  <div class="art" aria-hidden="true"><i></i><i></i><i></i></div>
  <h1>Seller agent.<br><span>For chats.</span></h1>
</main>
<details>
  <summary aria-label="Seller agent preview">
    <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="white" d="M16 3C8 3 2 8.3 2 15c0 4.1 2 7.3 5.4 9.5L6 30l7.7-3.3 2.3.2c8 0 14-5.2 14-11.9S24 3 16 3Z"/><path d="M10 15h.1m5.9 0h.1m5.9 0h.1" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/></svg>
  </summary>
  <section>
    <strong>Seller agent</strong>
    <p>This chat preview is for invited testers. Sign in with Vercel to continue.</p>
    <a href="https://rozo-seller-agent.vercel.app/selleragent">Open private preview</a>
  </section>
</details>
</html>`;
