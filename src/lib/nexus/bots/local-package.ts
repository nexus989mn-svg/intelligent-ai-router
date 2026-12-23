// V47 — pacote para rodar no computador/servidor do cliente: uma página de atendimento local
// (rede da empresa, totem, recepção) que conversa com o agente/AI OS. O "cérebro" continua na Nexus:
// regras, memória, agenda e segurança não ficam expostos no computador do cliente.
export function localPackageFiles(opts: { base: string; publicId: string; name: string }): Record<string, string> {
  const safe = opts.name.replace(/[<>&"]/g, "");
  return {
    "LEIA-ME.txt": [
      `${safe} — atendimento local`,
      "",
      "1. Instale o Node.js 20 ou mais novo (nodejs.org).",
      "2. Nesta pasta, rode:  node servidor.mjs",
      "3. Abra no navegador:  http://localhost:3333   (outros computadores da rede: http://IP-DESTE-PC:3333)",
      "",
      "Opcional: para as conversas entrarem como API (com o telefone/identificador da pessoa),",
      "copie .env.exemplo para .env e coloque a chave de API da Nexus (começa com nxk_).",
      "",
      "Precisa de internet: as respostas vêm da Nexus.",
    ].join("\n"),
    ".env.exemplo": "NEXUS_API_KEY=\nPORTA=3333\n",
    "package.json": JSON.stringify({ name: "atendimento-local", private: true, type: "module", scripts: { start: "node servidor.mjs" }, engines: { node: ">=20" } }, null, 2),
    "servidor.mjs": `// Servidor local: entrega a página e repassa as mensagens para a Nexus.
import http from "node:http";
import fs from "node:fs";
import crypto from "node:crypto";
const env = Object.fromEntries((fs.existsSync(".env") ? fs.readFileSync(".env", "utf8") : "").split(/\\r?\\n/).map((l) => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]));
const NEXUS = ${JSON.stringify(`${opts.base}/api/public/bot/${opts.publicId}`)};
const KEY = env.NEXUS_API_KEY || "";
const PORT = Number(env.PORTA || process.env.PORT || 3333);
const page = fs.readFileSync(new URL("./index.html", import.meta.url));
http.createServer(async (req, res) => {
  if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) return res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page);
  if (req.method === "POST" && req.url === "/chat") {
    let raw = "";
    for await (const c of req) { raw += c; if (raw.length > 20000) return res.writeHead(413).end(); }
    let b = {};
    try { b = JSON.parse(raw); } catch {}
    const visitor = String(b.visitor || crypto.randomUUID()).replace(/[^\\w-]/g, "").slice(0, 80);
    const body = KEY ? { text: b.text, contact: String(b.contact || visitor), name: b.name ?? null, phone: b.phone ?? null } : { text: b.text, visitor, name: b.name ?? null };
    try {
      const r = await fetch(NEXUS + "/chat", { method: "POST", headers: { "content-type": "application/json", ...(KEY ? { authorization: "Bearer " + KEY } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
      const j = await r.text();
      return res.writeHead(r.status, { "content-type": "application/json" }).end(j);
    } catch {
      return res.writeHead(502, { "content-type": "application/json" }).end(JSON.stringify({ error: "Sem conexão com a Nexus agora." }));
    }
  }
  res.writeHead(404).end();
}).listen(PORT, () => console.log("Atendimento local em http://localhost:" + PORT));
`,
    "index.html": `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe}</title>
<style>body{margin:0;font:16px system-ui,sans-serif;background:#0f1115;color:#eee;display:flex;flex-direction:column;height:100dvh}header{padding:14px 18px;background:#181b22;font-weight:600}#log{flex:1;overflow:auto;padding:16px;display:flex;flex-direction:column;gap:8px}.m{max-width:80%;padding:10px 12px;border-radius:14px;white-space:pre-wrap}.u{align-self:flex-end;background:#3b5bdb}.a{align-self:flex-start;background:#262a33}form{display:flex;gap:8px;padding:12px;background:#181b22}input{flex:1;padding:12px;border-radius:10px;border:1px solid #333;background:#0f1115;color:#eee;font-size:16px}button{padding:12px 16px;border-radius:10px;border:0;background:#f5c518;font-weight:600}</style></head>
<body><header>${safe}</header><div id="log" aria-live="polite"></div>
<form id="f"><input id="t" autocomplete="off" placeholder="Escreva sua mensagem" aria-label="Mensagem"><button>Enviar</button></form>
<script>
let v; try { v = localStorage.getItem("v") || crypto.randomUUID(); localStorage.setItem("v", v); } catch { v = crypto.randomUUID(); }
const log = document.getElementById("log"), t = document.getElementById("t");
const add = (txt, c) => { const d = document.createElement("div"); d.className = "m " + c; d.textContent = txt; log.appendChild(d); log.scrollTop = log.scrollHeight; };
document.getElementById("f").onsubmit = async (e) => { e.preventDefault(); const text = t.value.trim(); if (!text) return; t.value = ""; add(text, "u");
  try { const r = await fetch("/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, visitor: v }) }); const j = await r.json(); add(j.reply || j.error || "Uma pessoa da equipe vai te responder.", "a"); } catch { add("Sem conexão agora.", "a"); } };
</script></body></html>`,
  };
}
