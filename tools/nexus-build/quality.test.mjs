import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { qualityIssues, QUALITY } from "./build.mjs";

function proj(app) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-q-"));
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "App.tsx"), app);
  return dir;
}

test("reprova o que o dono reclamou: telefone no WhatsApp, @ sem ícone, número colado, sem menu, sem cena", () => {
  const dir = proj(`import { Phone } from "lucide-react";
export default () => <><header><b>Maison</b></header><a href={whatsappLink("x")}>WhatsApp <Phone /></a><p>@maison</p><p>Número oficial: 11936200449</p><span>instagram</span></>;`);
  const out = qualityIssues(dir, "landing").join("\n");
  for (const re of [/ícone de telefone/, /Instagram aparece sem o ícone/, /número colado/, /Falta o MENU/, /menu do celular/, /Pouco cinematográfico/, /microinterações/]) assert.match(out, re);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("aprova o padrão: menu, ícones oficiais, telefone formatado e ScrollTrigger", () => {
  const dir = proj(`import { ScrollTrigger } from "gsap/ScrollTrigger";
gsap.to(".a", { scrollTrigger: { trigger: ".a", pin: true, scrub: true } });
gsap.from(".b", { scrollTrigger: { trigger: ".b", scrub: true } });
export default () => <><header><button aria-expanded={false}>Menu</button><nav><a href="#a">A</a><a href="#b">B</a><a href="#c">C</a></nav></header>
<a href={whatsappLink("x")}><WhatsAppIcon /> WhatsApp</a><a href={instagramLink()}><InstagramIcon /> Instagram</a><p>{phoneDisplay()}</p><p>Abrir WhatsApp (11 93620-0449)</p></>;`);
  fs.writeFileSync(path.join(dir, "src", "styles.css"), ".btn:hover{opacity:.8}");
  assert.deepEqual(qualityIssues(dir, "landing"), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("as regras de qualidade valem para landing e sistema", () => {
  assert.ok(QUALITY.landing.some((r) => /WhatsAppIcon/.test(r)));
  assert.ok(QUALITY.sistema.some((r) => /Painel/.test(r)));
});

test("reprova CSS de remendo que perdeu o design system", () => {
  const dir = proj("export default () => <header>Site</header>");
  try {
    fs.writeFileSync(path.join(dir, "src/styles.css"), ".menu{color:var(--color-surface);gap:var(--space-sm)}");
    assert.match(qualityIssues(dir, "landing").join("\n"), /CSS incompleto.*--color-surface/);
    fs.writeFileSync(path.join(dir, "src/styles.css"), ":root{--color-surface:white;--space-sm:8px}.menu{color:var(--color-surface);gap:var(--space-sm)}");
    assert.ok(!qualityIssues(dir, "landing").some((issue) => issue.includes("CSS incompleto")));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
