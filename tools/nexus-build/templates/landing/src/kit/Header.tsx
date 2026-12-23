import { useEffect, useRef, useState } from "react";
import { WhatsAppIcon } from "../components/BrandIcons";
import { whatsappLink } from "../lib/site";
import { mediaUrl } from "./Media";
import type { SiteSpec } from "./types";

/** Cabeçalho com menu: no computador, links; no celular, menu em tela cheia (abre, fecha no X, no Esc e ao tocar num link). */
export function Header({ spec }: { spec: SiteSpec }) {
  const [open, setOpen] = useState(false);
  const [solid, setSolid] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const links = spec.sections.filter((s) => "nav" in s && s.nav).map((s) => ({ href: `#${s.id}`, label: (s as { nav: string }).nav }));
  const wa = whatsappLink(spec.contact.whatsappMessage || `Olá! Vim pelo site da ${spec.brand.name}.`);

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const close = () => {
    setOpen(false);
    btn.current?.focus();
  };

  return (
    <header className={`kit-header${solid ? " is-solid" : ""}`}>
      <a href="#top" className="kit-brand" aria-label={spec.brand.name}>
        {spec.brand.logo ? <img className="kit-brand__logo" src={mediaUrl(spec.brand.logo)} alt={spec.brand.name} /> : spec.brand.name}
      </a>
      <nav aria-label="Seções" className="kit-nav">
        {links.map((l) => (
          <a key={l.href} href={l.href}>{l.label}</a>
        ))}
      </nav>
      {wa && (
        <a className="kit-btn kit-btn--small kit-header__cta" href={wa} target="_blank" rel="noopener noreferrer">
          <WhatsAppIcon size={18} /> <span>Fale conosco</span>
        </a>
      )}
      <button ref={btn} className="kit-burger" aria-expanded={open} aria-controls="kit-menu" aria-label={open ? "Fechar menu" : "Abrir menu"} onClick={() => setOpen(!open)}>
        <span />
        <span />
      </button>
      <div id="kit-menu" className={`kit-menu${open ? " is-open" : ""}`} hidden={!open}>
        <button className="kit-menu__close" aria-label="Fechar menu" onClick={close}>×</button>
        <nav aria-label="Menu">
          {links.map((l) => (
            <a key={l.href} href={l.href} onClick={() => setOpen(false)}>{l.label}</a>
          ))}
        </nav>
        {wa && (
          <a className="kit-btn" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
            <WhatsAppIcon size={20} /> Chamar no WhatsApp
          </a>
        )}
      </div>
    </header>
  );
}
