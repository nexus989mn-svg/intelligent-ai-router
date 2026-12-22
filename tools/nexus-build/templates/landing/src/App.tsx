// O site é montado pela Nexus a partir de src/content/site.json (o modelo de IA só preenche esse arquivo).
// Os componentes ficam em src/kit e já vêm testados: cenas de rolagem, menu, WhatsApp, responsivo.
import { useLayoutEffect } from "react";
import data from "./content/site.json";
import { Footer, WhatsAppFloat } from "./kit/Footer";
import { Header } from "./kit/Header";
import { RenderSection } from "./kit/Sections";
import type { SiteSpec } from "./kit/types";
import "./kit/kit.css";

const spec = data as unknown as SiteSpec;

function applyTheme(t: SiteSpec["theme"]) {
  const r = document.documentElement.style;
  r.setProperty("--bg", t.bg);
  r.setProperty("--surface", t.surface);
  r.setProperty("--text", t.text);
  r.setProperty("--muted", t.muted);
  r.setProperty("--accent", t.accent);
  r.setProperty("--accent-text", t.accentText);
  r.setProperty("--radius", `${t.radius}px`);
  r.setProperty("--font-display", `"${t.fontDisplay}", Georgia, serif`);
  r.setProperty("--font-body", `"${t.fontBody}", system-ui, -apple-system, "Segoe UI", sans-serif`);
  r.setProperty("color-scheme", t.mode);
}

export default function App() {
  useLayoutEffect(() => applyTheme(spec.theme), []);
  return (
    <div id="top" className={`kit${spec.theme.grain ? " kit--grain" : ""}`}>
      <a className="kit-skip" href={`#${spec.sections[1]?.id ?? "top"}`}>Pular para o conteúdo</a>
      <Header spec={spec} />
      <main>
        {spec.sections.map((s) => (
          <RenderSection key={s.id} s={s} spec={spec} />
        ))}
      </main>
      <Footer spec={spec} />
      <WhatsAppFloat spec={spec} />
    </div>
  );
}
