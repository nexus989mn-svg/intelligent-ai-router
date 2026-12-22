import { InstagramIcon, WhatsAppIcon } from "../components/BrandIcons";
import { instagramLink, phoneDisplay, whatsappLink } from "../lib/site";
import type { SiteSpec } from "./types";

export function Footer({ spec }: { spec: SiteSpec }) {
  const wa = whatsappLink(spec.contact.whatsappMessage || `Olá! Vim pelo site da ${spec.brand.name}.`);
  const ig = instagramLink();
  return (
    <footer className="kit-footer">
      <div className="kit-footer__brand">
        <strong>{spec.brand.name}</strong>
        <span>{spec.brand.tagline}</span>
      </div>
      <div className="kit-footer__links">
        {wa && (
          <a href={wa} target="_blank" rel="noopener noreferrer">
            <WhatsAppIcon size={18} /> {phoneDisplay()}
          </a>
        )}
        {ig && (
          <a href={ig} target="_blank" rel="noopener noreferrer">
            <InstagramIcon size={18} /> Instagram
          </a>
        )}
        {spec.contact.email && <a href={`mailto:${spec.contact.email}`}>{spec.contact.email}</a>}
      </div>
      <small>
        © {new Date().getFullYear()} {spec.brand.name}
        {spec.brand.city ? ` · ${spec.brand.city}` : ""}
      </small>
    </footer>
  );
}

/** Botão flutuante de WhatsApp (ícone oficial), fora do caminho do conteúdo. */
export function WhatsAppFloat({ spec }: { spec: SiteSpec }) {
  const wa = whatsappLink(spec.contact.whatsappMessage || `Olá! Vim pelo site da ${spec.brand.name}.`);
  if (!wa) return null;
  return (
    <a className="kit-wa-float" href={wa} target="_blank" rel="noopener noreferrer" aria-label="Conversar no WhatsApp">
      <WhatsAppIcon size={28} />
    </a>
  );
}
