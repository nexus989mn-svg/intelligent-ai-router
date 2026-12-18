// Dados do negócio num lugar só. Nada inventado: o que não foi informado fica vazio e a seção some.
export const SITE = {
  name: "Empresa",
  tagline: "Frase curta que diz o que a empresa faz e para quem.",
  city: "",
  /** WhatsApp só com números e DDI (ex.: 5511999999999). Vazio = botão não aparece. */
  whatsapp: "",
  instagram: "",
  services: [] as { title: string; text: string }[],
};

export function whatsappLink(message: string) {
  const n = SITE.whatsapp.replace(/\D/g, "");
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(message)}` : null;
}
