// Local Seller agent demo. Include once with <script src="embed.js" defer></script>.
// Only canonical menu selections are shown. No API calls, credentials or storage.
(() => {
  const url = document.currentScript?.src;
  if (!url || document.querySelector("[data-seller-agent-demo]")) return;
  const host = document.createElement("div");
  host.dataset.sellerAgentDemo = "";
  const root = host.attachShadow({ mode: "open" });
  const find = (selector) => root.querySelector(selector);
  root.innerHTML = `<style>
*{box-sizing:border-box}
:host{all:initial;color:#11172d;font:15px/1.45 system-ui,sans-serif}
#launch{z-index:2147483646}
#download{display:block;text-align:center;color:#4545aa;font-size:13px;padding:10px 6px 0;text-underline-offset:3px}
dialog{background:white}
button,input{font:inherit;color:inherit;border:0;background:none}
button{cursor:pointer}
button:focus-visible,.input:focus-within{outline:3px solid #809aff;outline-offset:3px}
#launch,dialog{position:fixed;inset:auto max(20px,env(safe-area-inset-right)) max(20px,env(safe-area-inset-bottom)) auto}
#launch,#send{border-radius:50%;color:#433bd1;background:linear-gradient(140deg,#7484ff,#3524ba);width:68px;height:68px;box-shadow:0 8px 28px #332cd442}
#launch:hover{transform:translateY(-3px)}
svg{width:34px;display:block;margin:auto}
dialog{margin:0;border:1px solid #e5e8f1;padding:0;width:min(388px,calc(100vw - 40px));height:min(610px,calc(100dvh - 40px));max-width:none;max-height:none;box-shadow:0 20px 80px #19214b26;border-radius:24px;color:inherit}
dialog[open]{display:flex;flex-direction:column}
dialog::backdrop{background:#1519410a}
header,.input{display:flex;align-items:center;gap:8px}
header{border-bottom:1px solid #eee;padding:12px 16px}
header b{margin-right:auto;font-size:17px}
#reset,footer p{color:#525870;font-size:13px}
#close{font-size:26px;line-height:1.3}
.scroll{flex:1;overflow-y:auto;padding:18px;overscroll-behavior:contain}
p{margin:0 0 14px}
.user{margin-left:auto;border-radius:18px;background:#ebeeff;padding:10px 15px;width:fit-content}
#options{display:flex;flex-wrap:wrap;gap:8px}
#options button{background:#f7f8ff;border:1px solid #d4dafa;color:#3835ae;padding:10px 14px;border-radius:24px;font-size:14px}
footer{padding:8px 16px 12px}
footer p{margin-bottom:9px;font-size:12px}
.input{border:1px solid #ddd;border-radius:25px;padding:5px 5px 5px 14px}
input{outline:none;min-width:0;flex:1;font-size:16px}
#send{width:38px;height:38px;color:#fff;font-size:23px;box-shadow:none}
@media(max-width:480px){dialog{inset:0;width:100vw;height:100dvh;border:0;border-radius:0;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}}
</style>
<button id="launch" type="button" aria-haspopup="dialog" aria-label="Open seller chat" aria-controls="panel">
  <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="white" d="M16 3C8 3 2 8.3 2 15c0 4.1 2 7.3 5.4 9.5L6 30l7.7-3.3 2.3.2c8 0 14-5.2 14-11.9S24 3 16 3Z"/><path d="M10 15h.1m5.9 0h.1m5.9 0h.1" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/></svg>
</button>
<dialog id="panel" aria-labelledby="heading">
  <header><b id="heading">Seller agent</b><button id="reset" type="button">Start over</button><button type="button" id="close" aria-label="Close chat">×</button></header>
  <div class="scroll"><section role="log" aria-label="Airtime chat" aria-live="polite"></section><div id="options"></div></div>
  <footer>
    <p>Demo only. No payments. Leave out phone numbers.</p>
    <div class="input"><input type="text" aria-label="Airtime request" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Try MTN 500" maxlength="160"><button type="button" id="send" aria-label="Send">↑</button></div>
    <a id="download" download="embed.js">Download embed.js</a>
  </footer>
</dialog>
`;
  document.body.append(host);
  const download = find("#download");
  download.href = url;
  if (new URL(url).origin !== location.origin) download.remove();

  const networks = [
    ["MTN Nigeria", "mtn"],
    ["Airtel Nigeria", "airtel"],
    ["Glo Nigeria", "glo"],
    ["T2 Mobile (9mobile)", "t2", "9mobile"],
  ];
  const amounts = ["100", "200", "500", "1000", "2000"];
  const filler = new Set(
    "i want would like to please top up topup recharge buy send airtime on for with in nigeria nigerian ngn naira change make it instead".split(
      " ",
    ),
  );
  const panel = find("#panel");
  const input = find("input");
  const log = find("section");
  const options = find("#options");
  let network, amount;

  function parse(text) {
    let carrier, face;
    for (const word of text.replace(/₦/g, " ").trim().split(/\s+/)) {
      if (filler.has(word)) continue;
      const match = networks.find(([, ...aliases]) => aliases.includes(word));
      const value = word
        .replace(/^(?:n|ngn)(?=\d)/, "")
        .replace(/(ngn|naira)$/, "")
        .replace(/^([12]),000$/, "$1000");
      if (match && !carrier) carrier = match[0];
      else if (amounts.includes(value) && !face) face = value;
      else return null;
    }
    return carrier || face ? { carrier, face } : null;
  }

  function bubble(text, user = false) {
    const p = document.createElement("p");
    if (user) p.className = "user";
    p.textContent = text;
    log.append(p);
    while (log.children.length > 40) log.firstChild.remove();
  }

  function chip(label, value) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.onclick = () => {
      send(value);
      options.querySelector("button")?.focus({ preventScroll: true });
    };
    options.append(button);
  }

  function suggest() {
    options.replaceChildren();
    if (!network) for (const [name, alias] of networks) chip(name, alias);
    else if (!amount) for (const value of amounts) chip(value + " NGN", value);
    else {
      chip("Change network", "change network");
      chip("Change amount", "change amount");
    }
    chip("How do I pay?", "help");
    find(".scroll").scrollTop = find(".scroll").scrollHeight;
  }

  function reset() {
    network = amount = undefined;
    input.value = "";
    log.replaceChildren();
    bubble(
      "Hi! I can help you choose airtime for Nigeria. Which network would you like?",
    );
    suggest();
  }

  function send(raw) {
    input.value = "";
    const text = raw
      .trim()
      .toLowerCase()
      .replace(/[?!.]+$/, "");
    if (!text) return;
    if (/^(start over|reset|restart)$/.test(text)) return reset();
    if (/^(hi|hello|hey)$/.test(text)) {
      bubble("Hi!", true);
      bubble("Hello! Try a network and an amount, like MTN 500.");
    } else if (
      /^(help|how (do|can) i pay|what coins do you accept)$/.test(text)
    ) {
      bubble("How do I pay?", true);
      bubble(
        "At checkout you choose a token and network, enter the recipient and review the price. Payments are off in this demo.",
      );
    } else if (text === "change network") {
      network = undefined;
      bubble("Which network should I use instead?");
    } else if (text === "change amount") {
      amount = undefined;
      bubble("How much airtime would you like?");
    } else {
      const selection = parse(text);
      if (!selection) {
        bubble(
          "Try a network and amount, like MTN 500. Leave out phone numbers.",
        );
      } else {
        network = selection.carrier ?? network;
        amount = selection.face ?? amount;
        bubble(
          [selection.carrier, selection.face && selection.face + " NGN"]
            .filter(Boolean)
            .join(" · "),
          true,
        );
        if (!network) bubble("Which network would you like?");
        else if (!amount) bubble("How much airtime would you like?");
        else
          bubble(
            network +
              " · " +
              amount +
              " NGN. Checkout is off in this demo. You can change the network or amount.",
          );
      }
    }
    suggest();
  }

  find("#launch").onclick = () => panel.showModal();
  find("#close").onclick = () => panel.close();
  panel.onclose = () => {
    input.value = "";
    find("#launch").focus();
  };
  find("#reset").onclick = reset;
  find("#send").onclick = () => {
    send(input.value);
    input.focus();
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) send(input.value);
  };
  reset();
})();
