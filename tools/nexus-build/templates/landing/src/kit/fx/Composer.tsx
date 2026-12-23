import { Particles, type ParticleKind } from "./Particles";
import { CameraMove, MaskReveal, Crossfade, StackAssemble, DepthLayers } from "./Scroll";
import { SplitText } from "./Text";
import { Ring3D } from "./Ring3D";
import { whatsappLink } from "../../lib/site";
import type { Media as M } from "../types";

type Item = { title?: string; text?: string; media: M };
export type ComposedProps = {
  /** técnicas escolhidas pelo roteiro (nomes do catálogo fx) */
  fx?: string[];
  brand?: string;
  title?: string;
  subtitle?: string;
  cta?: string;
  /** esta cena é a abertura do site (mostra marca + botão do WhatsApp) */
  opening?: boolean;
  particles?: ParticleKind;
  media?: M[];
  items?: Item[];
};

/**
 * Cena montada pela Nexus só com peças testadas, a partir do roteiro. É a rede de segurança: quando o
 * programador não consegue escrever a cena, o roteiro ainda vira cinema (nunca foto parada).
 */
export function ComposedScene({ fx = [], brand = "", title = "", subtitle = "", cta = "Falar no WhatsApp", opening = false, particles, media = [], items = [] }: ComposedProps) {
  const has = (n: string) => fx.some((x) => x.toLowerCase() === n.toLowerCase());
  const pics = media.filter((m) => m?.src);
  const list: Item[] = items.length ? items : pics.map((m) => ({ media: m, title: m.alt }));
  const kind: ParticleKind | null = particles ?? (has("Particles") ? "dust" : null);
  const copy = (
    <div className="fx-comp__copy">
      {opening && brand ? <SplitText as="h1" text={brand} by="char" /> : title ? <SplitText as="h2" text={title} /> : null}
      {opening && title ? <p className="fx-comp__lead">{title}</p> : null}
      {subtitle ? <p className="fx-comp__sub">{subtitle}</p> : null}
      {opening ? (
        <a className="fx-comp__cta" href={whatsappLink(`Olá! Vim pelo site${brand ? ` da ${brand}` : ""}.`)}>
          {cta}
        </a>
      ) : null}
    </div>
  );
  const style = (
    <style>{`
      .fx-comp { position: relative; }
      .fx-comp__copy { position: relative; z-index: 2; height: 100%; display: grid; place-content: center; text-align: center; gap: .9rem; padding: 6rem 1.25rem 3rem; color: #fff; text-shadow: 0 2px 24px rgba(0,0,0,.6); }
      .fx-comp__copy h1, .fx-comp__copy h2 { font-family: var(--font-display); line-height: 1.02; margin: 0; }
      .fx-comp__copy h1 { font-size: clamp(2.6rem, 8vw, 6rem); }
      .fx-comp__copy h2 { font-size: clamp(2rem, 5vw, 3.6rem); }
      .fx-comp__lead { font-size: 1.2rem; margin: 0; }
      .fx-comp__sub { opacity: .85; margin: 0 auto; max-width: 38rem; }
      .fx-comp__cta { justify-self: center; background: var(--accent); color: var(--accent-text); padding: .9rem 1.4rem; border-radius: 999px; text-decoration: none; font-weight: 600; text-shadow: none; }
      .fx-comp__head { text-align: center; padding: 4rem 1.25rem 0; }
      .fx-comp__head h2 { font-family: var(--font-display); font-size: clamp(2rem, 5vw, 3.4rem); margin: 0; }
      .fx-comp__head p { color: var(--muted); margin: .6rem auto 0; max-width: 38rem; }
    `}</style>
  );
  const head = title || subtitle ? (
    <div className="fx-comp__head">
      {title ? <SplitText as="h2" text={title} /> : null}
      {subtitle ? <p>{subtitle}</p> : null}
    </div>
  ) : null;

  // técnica principal (na ordem em que o roteiro costuma pedir), com partículas e texto por cima
  if (has("Ring3D") && list.length >= 3)
    return (
      <div className="fx-comp">
        {style}
        {head}
        <Ring3D items={list} label={title || "Galeria"} />
      </div>
    );
  if (has("StackAssemble") && pics.length >= 2)
    return (
      <div className="fx-comp">
        {style}
        <StackAssemble title={head} base={pics.length > 3 ? pics[0] : undefined} layers={(pics.length > 3 ? pics.slice(1) : pics).map((m, i) => ({ media: m, label: m.alt, from: (["top", "left", "right", "bottom"] as const)[i % 4] }))} />
      </div>
    );
  if (has("Crossfade") && list.length >= 2)
    return (
      <div className="fx-comp">
        {style}
        {head}
        <Crossfade items={list} />
      </div>
    );
  if (has("MaskReveal") && pics[0] && !opening)
    return (
      <div className="fx-comp">
        {style}
        <MaskReveal media={pics[0]} shape="circle">
          <div style={{ position: "absolute", inset: 0, background: "linear-gradient(0deg, rgba(0,0,0,.55), transparent 60%)" }} />
          {copy}
        </MaskReveal>
      </div>
    );
  if (has("DepthLayers") && pics.length >= 2)
    return (
      <div className="fx-comp">
        {style}
        <DepthLayers height="100vh" layers={[{ media: pics[0], depth: -1 }, { media: pics[1], depth: 1, style: { inset: "18% 22%" } }]}>
          {kind ? <Particles kind={kind} /> : null}
          {copy}
        </DepthLayers>
      </div>
    );
  // padrão: câmera andando na foto (com partículas se o roteiro pediu)
  return (
    <div className="fx-comp">
      {style}
      <CameraMove media={pics[0] ?? { src: "", alt: title || brand }} from={{ scale: 1.22 }} to={{ scale: 1 }} height={opening ? "100vh" : "90vh"} eager={opening}>
        {kind ? <Particles kind={kind} /> : null}
        <div style={{ position: "absolute", inset: 0, background: "radial-gradient(circle at 50% 60%, transparent 0, rgba(0,0,0,.55) 75%)" }} aria-hidden="true" />
        {copy}
      </CameraMove>
    </div>
  );
}
