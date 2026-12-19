import { Reveal } from "./components/Reveal";
import { WhatsAppIcon } from "./components/BrandIcons";
import { SITE, whatsappLink } from "./lib/site";

export default function App() {
  const wa = whatsappLink(`Olá! Vim pelo site da ${SITE.name} e quero um orçamento.`);
  return (
    <>
      <header className="nav">
        <a href="#inicio" className="brand">{SITE.name}</a>
        {/* menu: um link para cada seção; no celular vira botão que abre a lista */}
        <nav aria-label="Seções">
          <a href="#inicio">Início</a>
          {SITE.services.length > 0 && <a href="#servicos">Serviços</a>}
        </nav>
        {wa && (
          <a className="btn btn-small" href={wa} target="_blank" rel="noopener noreferrer">
            <WhatsAppIcon size={18} /> Falar no WhatsApp
          </a>
        )}
      </header>
      <main>
        <section id="inicio" className="hero">
          <Reveal>
            <h1>{SITE.name}</h1>
            <p className="lead">{SITE.tagline}</p>
            {wa && (
              <a className="btn" href={wa} target="_blank" rel="noopener noreferrer">
                <WhatsAppIcon size={20} /> Pedir orçamento
              </a>
            )}
          </Reveal>
        </section>
        {SITE.services.length > 0 && (
          <section id="servicos" className="section">
            <h2>Serviços</h2>
            <div className="grid">
              {SITE.services.map((s, i) => (
                <Reveal key={s.title} delay={i * 80}>
                  <article className="card">
                    <h3>{s.title}</h3>
                    <p>{s.text}</p>
                  </article>
                </Reveal>
              ))}
            </div>
          </section>
        )}
      </main>
      <footer className="footer">
        <p>
          © {new Date().getFullYear()} {SITE.name}
          {SITE.city ? ` · ${SITE.city}` : ""}
        </p>
      </footer>
    </>
  );
}
