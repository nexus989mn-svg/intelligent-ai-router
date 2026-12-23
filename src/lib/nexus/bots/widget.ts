// V46 — balão de atendimento + botão "Agendar" para QUALQUER site (WordPress, Wix, HTML, site da Nexus…).
// O cliente cola uma linha: <script src="https://…/api/public/bot/<id>/widget.js" async></script>
// Tudo fica dentro de um Shadow DOM (não briga com o CSS do site) e fala só com a API pública do agente.

export function widgetScript(base: string, publicId: string) {
  const api = `${base.replace(/\/$/, "")}/api/public/bot/${publicId}`;
  return `(function(){
if (window.__nexusBot_${publicId}) return; window.__nexusBot_${publicId} = 1;
var API = ${JSON.stringify(api)};
var vid; try { vid = localStorage.getItem("nexus_vid") || ""; if (!vid) { vid = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()); localStorage.setItem("nexus_vid", vid); } } catch (e) { vid = "v" + Date.now() + Math.random().toString(36).slice(2); }
var host = document.createElement("div"); host.setAttribute("data-nexus-bot", ""); document.body.appendChild(host);
var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
function el(tag, attrs, text) { var e = document.createElement(tag); for (var k in attrs || {}) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; }
function j(path, body) { return fetch(API + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}).then(function (r) { return r.json().catch(function(){ return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || "Falhou"); return d; }); }); }
fetch(API + "/info").then(function (r) { return r.json(); }).then(function (info) {
  if (!info || !info.name) return;
  var c = info.color || "#111827";
  var css = el("style"); css.textContent = ":host{all:initial}*{box-sizing:border-box;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}"
  + ".nb-launch{position:fixed;right:18px;bottom:18px;z-index:2147483000;display:flex;gap:8px;align-items:center}"
  + ".nb-btn{border:0;border-radius:999px;padding:13px 18px;font-weight:700;font-size:15px;cursor:pointer;color:#fff;background:" + c + ";box-shadow:0 8px 24px rgba(0,0,0,.25)}"
  + ".nb-btn.alt{background:#fff;color:" + c + "}"
  + ".nb-panel{position:fixed;right:18px;bottom:80px;z-index:2147483001;width:min(380px,calc(100vw - 24px));height:min(560px,calc(100vh - 110px));background:#fff;color:#111;border-radius:18px;box-shadow:0 18px 60px rgba(0,0,0,.3);display:none;flex-direction:column;overflow:hidden}"
  + ".nb-panel.on{display:flex}.nb-head{padding:14px 16px;background:" + c + ";color:#fff;font-weight:700;display:flex;justify-content:space-between;align-items:center}"
  + ".nb-x{background:transparent;border:0;color:#fff;font-size:22px;cursor:pointer;min-width:44px;min-height:44px}"
  + ".nb-log{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:#f6f6f7}"
  + ".nb-m{max-width:85%;padding:9px 12px;border-radius:14px;white-space:pre-wrap;line-height:1.4;font-size:14px}"
  + ".nb-u{align-self:flex-end;background:" + c + ";color:#fff}.nb-a{align-self:flex-start;background:#fff;border:1px solid #e5e5e5}"
  + ".nb-form{display:flex;gap:6px;padding:10px;border-top:1px solid #eee}.nb-in{flex:1;border:1px solid #ddd;border-radius:12px;padding:10px;font-size:14px}"
  + ".nb-send{border:0;border-radius:12px;background:" + c + ";color:#fff;padding:0 14px;font-weight:700;cursor:pointer;min-height:44px}"
  + ".nb-book{padding:12px;display:grid;gap:8px;overflow:auto}.nb-book label{font-size:13px;display:grid;gap:4px}"
  + ".nb-book select,.nb-book input{border:1px solid #ddd;border-radius:10px;padding:9px;font-size:14px}"
  + ".nb-slots{display:flex;flex-wrap:wrap;gap:6px}.nb-slot{border:1px solid " + c + ";background:#fff;color:" + c + ";border-radius:10px;padding:8px 10px;cursor:pointer;min-height:40px}"
  + ".nb-slot.sel{background:" + c + ";color:#fff}.nb-msg{font-size:13px;color:#555}";
  root.appendChild(css);
  var launch = el("div", { class: "nb-launch" });
  var openChat = el("button", { class: "nb-btn", type: "button", "aria-label": "Conversar com " + info.name }, "Conversar");
  launch.appendChild(openChat);
  var openBook = null;
  if (info.booking && info.services && info.services.length) { openBook = el("button", { class: "nb-btn alt", type: "button" }, "Agendar"); launch.insertBefore(openBook, openChat); }
  root.appendChild(launch);
  var panel = el("div", { class: "nb-panel", role: "dialog", "aria-label": info.name });
  var head = el("div", { class: "nb-head" }); var title = el("span", {}, info.name); var x = el("button", { class: "nb-x", type: "button", "aria-label": "Fechar" }, "×");
  head.appendChild(title); head.appendChild(x); panel.appendChild(head);
  var body = el("div", { style: "flex:1;display:flex;flex-direction:column;min-height:0" }); panel.appendChild(body); root.appendChild(panel);
  x.onclick = function () { panel.classList.remove("on"); };
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") panel.classList.remove("on"); });
  function chatView() {
    body.innerHTML = ""; title.textContent = info.name;
    var log = el("div", { class: "nb-log", "aria-live": "polite" }); body.appendChild(log);
    function add(t, who) { var m = el("div", { class: "nb-m " + (who === "u" ? "nb-u" : "nb-a") }, t); log.appendChild(m); log.scrollTop = log.scrollHeight; }
    if (info.greeting) add(info.greeting, "a");
    var f = el("form", { class: "nb-form" }); var i = el("input", { class: "nb-in", placeholder: "Escreva sua mensagem", "aria-label": "Mensagem", maxlength: "2000" }); var s = el("button", { class: "nb-send", type: "submit" }, "Enviar");
    f.appendChild(i); f.appendChild(s); body.appendChild(f);
    f.onsubmit = function (e) { e.preventDefault(); var t = i.value.trim(); if (!t) return; i.value = ""; add(t, "u"); s.disabled = true;
      j("/chat", { visitor: vid, text: t }).then(function (d) { if (d.reply) add(d.reply, "a"); }).catch(function () { add("Não consegui enviar agora. Tente de novo em instantes.", "a"); }).then(function () { s.disabled = false; i.focus(); }); };
    setTimeout(function(){ i.focus(); }, 50);
  }
  function bookView() {
    body.innerHTML = ""; title.textContent = "Agendar - " + info.name;
    var b = el("div", { class: "nb-book" }); body.appendChild(b);
    var ls = el("label", {}, "Serviço"); var sel = el("select"); info.services.forEach(function (sv) { var o = el("option", { value: sv.id }, sv.name + " (" + sv.duration_min + " min" + (sv.price ? ", " + sv.price : "") + ")"); sel.appendChild(o); }); ls.appendChild(sel); b.appendChild(ls);
    var ld = el("label", {}, "Dia"); var d = el("input", { type: "date" }); var today = new Date(); d.value = today.toISOString().slice(0, 10); d.min = d.value; ld.appendChild(d); b.appendChild(ld);
    var slots = el("div", { class: "nb-slots", "aria-label": "Horários livres" }); b.appendChild(slots);
    var ln = el("label", {}, "Seu nome"); var n = el("input", { autocomplete: "name", maxlength: "120" }); ln.appendChild(n); b.appendChild(ln);
    var lp = el("label", {}, "WhatsApp"); var p = el("input", { autocomplete: "tel", inputmode: "tel", maxlength: "20" }); lp.appendChild(p); b.appendChild(lp);
    var go = el("button", { class: "nb-send", type: "button" }, "Confirmar horário"); b.appendChild(go);
    var msg = el("p", { class: "nb-msg", "aria-live": "polite" }); b.appendChild(msg);
    var chosen = "";
    function load() { slots.innerHTML = ""; chosen = ""; msg.textContent = "Carregando horários...";
      fetch(API + "/slots?service=" + encodeURIComponent(sel.value) + "&date=" + d.value).then(function (r) { return r.json(); }).then(function (r) { msg.textContent = r.slots && r.slots.length ? "" : "Nenhum horário livre neste dia.";
        (r.slots || []).forEach(function (t) { var bt = el("button", { class: "nb-slot", type: "button" }, t); bt.onclick = function () { chosen = t; [].forEach.call(slots.children, function (c) { c.classList.remove("sel"); }); bt.classList.add("sel"); }; slots.appendChild(bt); }); }).catch(function(){ msg.textContent = "Não consegui carregar os horários."; }); }
    sel.onchange = load; d.onchange = load; load();
    go.onclick = function () { if (!chosen) { msg.textContent = "Escolha um horário."; return; } if (!n.value.trim()) { msg.textContent = "Informe seu nome."; return; } go.disabled = true; msg.textContent = "Agendando...";
      j("/book", { service: sel.value, date: d.value, time: chosen, name: n.value.trim(), phone: p.value.trim(), visitor: vid }).then(function (r) { msg.textContent = "Agendado! " + r.when + ". Código " + r.code + "."; load(); }).catch(function (e) { msg.textContent = e.message || "Não foi possível agendar."; }).then(function(){ go.disabled = false; }); };
  }
  openChat.onclick = function () { chatView(); panel.classList.add("on"); };
  if (openBook) openBook.onclick = function () { bookView(); panel.classList.add("on"); };
}).catch(function () {});
})();`;
}
