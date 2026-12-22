// Dados do negócio num lugar só. Nada inventado: o que não foi informado fica vazio e a seção some.
import spec from "../content/site.json";

// V39: os dados vêm do site.json que a Nexus monta (o modelo de IA só preenche esse arquivo).
export const SITE = {
  name: spec.brand.name,
  tagline: spec.brand.tagline,
  city: spec.brand.city ?? "",
  /** WhatsApp só com números e DDI (ex.: 5511999999999). Vazio = botão não aparece. */
  whatsapp: spec.contact.whatsapp ?? "",
  instagram: spec.contact.instagram ?? "",
  services: [] as { title: string; text: string }[],
};

export function whatsappLink(message: string) {
  const n = SITE.whatsapp.replace(/\D/g, "");
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(message)}` : null;
}

/** Telefone para MOSTRAR na tela: "(11) 93620-0449". Nunca mostre os números colados. */
export function phoneDisplay(raw = SITE.whatsapp) {
  let d = raw.replace(/\D/g, "");
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return raw;
}

/** Instagram: link do perfil (mostre com <InstagramIcon /> de components/BrandIcons, nunca só "@"). */
export function instagramLink() {
  const u = SITE.instagram.replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, "");
  return u ? `https://instagram.com/${u}` : null;
}
