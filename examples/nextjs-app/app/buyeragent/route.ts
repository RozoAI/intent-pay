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
<title>Buyer Agent demo · ROZO</title>
<style>
*{box-sizing:border-box}
body{margin:0;color:#11172d;background:radial-gradient(ellipse at 70% 40%,#e1e7ff,transparent 58%),#f7f8fc;font:16px/1.5 system-ui,sans-serif}
a{color:inherit;text-decoration:none}
a:hover{text-decoration:underline}
header,main,footer{width:min(1100px,90%);margin:auto}
header,footer,nav,.brand,.top,.row{display:flex;align-items:center;gap:20px}
header,footer,.top{justify-content:space-between}
header{padding:28px 0;font-weight:550;font-size:14px}
.brand{font-size:20px;font-weight:800;gap:11px;letter-spacing:-.04em}
.mark{display:flex;gap:2px;transform:rotate(-10deg)}
.mark i{width:12px;height:12px;border-radius:50%;background:radial-gradient(circle at 30% 22%,#dce8ff,#8ba3ff 29%,#5147e6 69%,#aaaaff)}
.mark i:nth-child(2){transform:translateY(-35%)}
main{min-height:calc(100svh - 170px);display:grid;grid-template-columns:1.15fr 1fr;align-items:center;gap:6%;padding:50px 0 74px}
h1{font-size:clamp(48px,6.3vw,82px);line-height:1.01;letter-spacing:-.062em;font-weight:680;margin:0}
h1 span{color:#5161df}
p{color:#515975;margin:22px 0 30px;font-size:19px;max-width:440px}
.primary{display:inline-block;padding:15px 24px;background:#151b34;color:white;border-radius:14px;font-weight:600}
.primary:hover{background:#3444c3;text-decoration:none}
small{display:block;color:#535e78;font-size:14px;margin-top:18px;max-width:400px}
article{border-radius:30px;box-shadow:0 28px 70px -25px #34418d45;background:white;border:1px solid #dce1f4;padding:26px}
.top{padding-bottom:20px;border-bottom:1px solid #edf0f8;font-size:17px}
.top span{color:#565d80;font-size:13px}
.bubble{border-radius:20px 20px 4px 20px;background:#5363da;color:white;padding:12px 17px;margin:24px 0 20px auto;width:fit-content;max-width:90%}
.row{border:1px solid #dfe3f2;padding:14px;border-radius:16px;margin-top:12px;font-weight:600;gap:14px}
.row:hover{border-color:#5363da;background:#f6f7ff;text-decoration:none}
.row small{margin:2px 0 0;font-size:13px;font-weight:400}
.row svg{width:44px;height:44px;padding:10px;background:#eef0ff;color:#4352c6;border-radius:13px;flex:none}
.row b{margin-left:auto;color:#5363da;font-size:19px}
ol{margin:24px 0 0;display:flex;justify-content:space-between;gap:6px;color:#48516a;list-style:none;padding:0;font-size:13px}
li{border-top:3px solid #dce1fa;padding-top:9px;flex:1}
li:first-child{border-color:#5363da}
footer{border-top:1px solid #dfe2ee;padding:22px 0 30px;color:#4d5572;font-size:14px}
@media(max-width:800px){main{grid-template-columns:1fr;gap:32px;padding:24px 0 42px;max-width:540px}header{padding:20px 0}h1{font-size:clamp(42px,11vw,66px)}p{margin:16px 0 22px;font-size:17px}article{padding:18px;border-radius:22px}.row{padding:12px;gap:10px}footer{flex-wrap:wrap;gap:12px}ol{font-size:12px}nav{gap:12px}.brand{font-size:17px}}
</style>
<header>
  <a class="brand" href="https://rozo.ai/#agents"><span class="mark" aria-hidden="true"><i></i><i></i><i></i></span>ROZO</a>
  <nav><a href="https://rozo.ai/#agents">For agents</a><a href="https://docs.rozo.ai/integration/buyer-api">API docs ↗</a></nav>
</header>
<main>
  <section>
    <h1>Buyer agent.<br><span>Shop in chat.</span></h1>
    <p>Find a gift card or top up a phone. Review the price, pay from your wallet and track the order in ROZO Chat.</p>
    <a class="primary" href="https://rozo.ai/chat" target="_blank" rel="noopener noreferrer">Open ROZO Chat ↗</a>
    <small>Opens a new tab on rozo.ai. You can browse for free. Payments are real and require your confirmation.</small>
  </section>
  <article aria-label="Try a purchase">
    <div class="top"><strong>Try Buyer Agent</strong><span>Live chat ↗</span></div>
    <div class="bubble">What can I buy?</div>
    Choose a service to open it in chat.
    <a class="row" href="https://rozo.ai/chat?gift=1" target="_blank" rel="noopener noreferrer">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M2 8h20v4H2zM4 12v9h16v-9M12 8v13M12 8C3 8 4 2 7 2q3 0 5 6c9 0 8-6 5-6q-3 0-5 6Z"/></svg>
      <span>Buy a gift card<small>Browse brands and amounts</small></span><b aria-hidden="true">↗</b>
    </a>
    <a class="row" href="https://rozo.ai/chat?airtime=1" target="_blank" rel="noopener noreferrer">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M10 18h4M9 5h6"/></svg>
      <span>Top up a phone<small>Choose a country and operator</small></span><b aria-hidden="true">↗</b>
    </a>
    <ol aria-label="How it works"><li>1. Get a quote</li><li>2. Confirm &amp; pay</li><li>3. Track order</li></ol>
  </article>
</main>
<footer><a href="https://rozo.ai/#agents-setup">Add to your agent ↗</a><a href="/selleragent">Seller Agent demo →</a></footer>
</html>`;
