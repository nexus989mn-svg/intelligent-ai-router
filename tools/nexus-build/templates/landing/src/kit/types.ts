// Formato do site que a Nexus monta. O modelo de IA só preenche este JSON (src/content/site.json);
// todo o código vem do kit, testado. Ver tools/nexus-build/engine.mjs.
export type Media = { src: string; alt: string };
export type Link = { label: string; href: string };

export type Theme = {
  mode: "dark" | "light";
  bg: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  fontDisplay: string;
  fontBody: string;
  radius: number;
  grain: boolean;
};

export type Section =
  | { type: "hero-layers"; id: string; nav?: string; eyebrow?: string; title: string; subtitle?: string; cta?: string; secondary?: Link; background: Media; foreground?: Media }
  | { type: "hero-split"; id: string; nav?: string; eyebrow?: string; title: string; subtitle?: string; cta?: string; secondary?: Link; media: Media }
  | { type: "scroll-story"; id: string; nav?: string; eyebrow?: string; title: string; steps: { title: string; text: string; media: Media }[] }
  | { type: "horizontal-gallery"; id: string; nav?: string; eyebrow?: string; title: string; intro?: string; items: { title: string; text?: string; tag?: string; media: Media }[] }
  | { type: "feature-grid"; id: string; nav?: string; eyebrow?: string; title: string; intro?: string; items: { title: string; text: string }[] }
  | { type: "split-media"; id: string; nav?: string; eyebrow?: string; title: string; text: string; bullets?: string[]; media: Media; reverse?: boolean }
  | { type: "text-reveal"; id: string; nav?: string; text: string }
  | { type: "process"; id: string; nav?: string; eyebrow?: string; title: string; steps: { title: string; text: string }[] }
  | { type: "marquee"; id: string; items: string[] }
  | { type: "faq"; id: string; nav?: string; title: string; items: { q: string; a: string }[] }
  | { type: "cta-band"; id: string; title: string; text?: string; cta: string }
  | { type: "contact"; id: string; nav?: string; eyebrow?: string; title: string; text?: string; options?: string[] }
  | { type: "location"; id: string; nav?: string; title: string; address: string; hours?: string; mapsUrl?: string }
  | { type: "immersion"; id: string; nav?: string; eyebrow?: string; title: string; subtitle?: string; result: Media; stages: { title: string; text: string; label?: string; kind?: "linhas" | "cor" | "camada" | "revelar"; media?: Media; tool?: Media }[]; items?: { label: string; media?: Media }[] }
  | { type: "model3d"; id: string; nav?: string; eyebrow?: string; title: string; text?: string; model?: { src?: string; alt: string; poster?: string; gerar?: string }; points?: { title: string; text?: string }[] }
  | { type: "shop"; id: string; nav?: string; eyebrow?: string; title: string; intro?: string; items: { name: string; text?: string; price?: string; media?: Media }[] }
  | { type: "custom"; id: string; nav?: string; component: string; props?: Record<string, unknown> };

export type SiteSpec = {
  brand: { name: string; tagline: string; city?: string; logo?: string };
  seo: { title: string; description: string };
  theme: Theme;
  contact: { whatsapp?: string; whatsappMessage?: string; instagram?: string; email?: string; address?: string; hours?: string };
  sections: Section[];
};
