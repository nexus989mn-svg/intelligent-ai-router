import { useRef } from "react";
import { Particles, type ParticleKind } from "./Particles";
import { useScene, gsap } from "../motion";
import { Media } from "../Media";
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
  /** o roteiro em texto (a Nexus usa para escolher a técnica quando o roteiro não disse) */
  story?: string;
};

/**
 * Cena montada pela Nexus só com peças testadas, a partir do roteiro. É a rede de segurança: quando o
 * programador não consegue escrever a cena, o roteiro ainda vira cinema (nunca foto parada).
 */
export function ComposedScene({ fx = [], story = "", brand = "", title = "", subtitle = "", cta = "Falar no WhatsApp", opening = false, particles, media = [], items = [] }: ComposedProps) {
  const told = fx.filter((x) => !/^(nova|particles|splittext|counter)$/i.test(x)).length > 0;
  const guess = told ? [] : /carross|galeria|vitrine|anel/i.test(story) ? ["Ring3D"] : /linha do tempo|etapa|timeline|antes e depois|jornada|horas/i.test(story) ? ["Crossfade"] : /camada|monta|ingredient|peça/i.test(story) ? ["StackAssemble"] : /revela|máscara|mascara|abre/i.test(story) ? ["MaskReveal"] : /profundidade|parallax/i.test(story) ? ["DepthLayers"] : [];
  const all = [...fx, ...guess];
  const has = (n: string) => all.some((x) => x.toLowerCase() === n.toLowerCase());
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
        <StackAssemble title={head} base={pics.length > 3 ? pics[0] : undefined} layers={(pics.length > 3 ? pics.slice(1) : pics).map((m, i, arr) => ({
            media: m,
            label: m.alt,
            from: (["bottom", "left", "right", "bottom"] as const)[i % 4],
            // fotos inteiras não "encaixam" como recorte: cada camada fica um pouco menor e girada, como fotos empilhadas
            style: { inset: `${(arr.length - 1 - i) * 0 + i * 7}%`, rotate: `${(i % 2 ? 1 : -1) * (2 + i)}deg`, borderRadius: "var(--radius)", overflow: "hidden", boxShadow: "0 20px 50px rgba(0,0,0,.45)" },
          }))} />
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
  // abertura: um plano de cinema (não uma foto parada)
  if (opening) return <OpeningFilm brand={brand} title={title} subtitle={subtitle} cta={cta} media={pics[0]} particles={kind ?? "smoke"} embers={/forno|lenha|fogo|brasa|grelha|churras/i.test(`${story} ${title} ${subtitle}`)} />;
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


/**
 * Abertura em plano de cinema: a imagem nasce do escuro (desfocada, de perto), faixas de cinema entram,
 * a fumaça cobre e, ao rolar, a fumaça se dissipa e a câmera recua revelando a foto inteira; o título sobe e sai.
 * Sem animação: tudo aparece parado e legível.
 */
function OpeningFilm({ brand, title, subtitle, cta, media, particles, embers }: { brand: string; title: string; subtitle: string; cta: string; media?: M; particles: ParticleKind; embers: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useScene(ref, (root, mm) => {
    const q = (s: string) => root.querySelector<HTMLElement>(s);
    const pic = q(".fx-op__pic");
    const fog = q(".fx-op__fog");
    const copy = q(".fx-op__copy");
    const bars = root.querySelectorAll<HTMLElement>(".fx-op__bar");
    const letters = root.querySelectorAll<HTMLElement>(".fx-op__ch");
    const rest = root.querySelectorAll<HTMLElement>(".fx-op__rest");
    // 1) o plano de abertura (uma vez, ao carregar)
    const intro = gsap.timeline({ defaults: { ease: "power3.out" } });
    intro
      .fromTo(pic, { scale: 1.45, filter: "blur(10px) brightness(.2)" }, { scale: 1.18, filter: "blur(0px) brightness(.62)", duration: 2.6 }, 0)
      .fromTo(bars, { scaleY: 0 }, { scaleY: 1, duration: 1.2, stagger: 0 }, 0.2)
      .fromTo(letters, { yPercent: 60, opacity: 0, filter: "blur(8px)" }, { yPercent: 0, opacity: 1, filter: "blur(0px)", duration: 1.1, stagger: 0.045 }, 0.6)
      .fromTo(rest, { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, stagger: 0.15 }, 1.4);
    // 2) rolagem: a fumaça se dissipa e a câmera recua revelando a foto; o título sobe e sai
    const scroll = (len: string) =>
      gsap
        .timeline({ scrollTrigger: { trigger: root, start: "top top", end: len, scrub: 0.7, pin: true, anticipatePin: 1, invalidateOnRefresh: true } })
        .to(fog, { opacity: 0, ease: "none" }, 0)
        .to(pic, { scale: 1, filter: "blur(0px) brightness(.95)", ease: "none" }, 0)
        .to(copy, { yPercent: -35, opacity: 0, ease: "none" }, 0.35)
        .to(bars, { scaleY: 0, ease: "none" }, 0.6);
    mm.add("(min-width: 768px)", () => scroll("+=110%"));
    mm.add("(max-width: 767px)", () => scroll("+=60%"));
  });
  const chars = Array.from(brand || title);
  return (
    <div ref={ref} className="fx-op">
      <style>{`
        .fx-op { position: relative; height: 100vh; height: 100svh; overflow: hidden; background: #000; }
        .fx-op__pic { position: absolute; inset: 0; transform-origin: 50% 55%; will-change: transform, filter; filter: brightness(.95); }
        .fx-op__fog { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(ellipse at 50% 70%, rgba(40,32,28,.15) 0, rgba(12,10,9,.78) 70%), linear-gradient(0deg, rgba(0,0,0,.65), transparent 45%); }
        .fx-op__bar { position: absolute; left: 0; right: 0; height: 9vh; background: #000; z-index: 3; transform: scaleY(0); }
        .fx-op__bar--t { top: 0; transform-origin: top; } .fx-op__bar--b { bottom: 0; transform-origin: bottom; }
        .fx-op__copy { position: relative; z-index: 4; height: 100%; display: grid; place-content: center; text-align: center; gap: 1rem; padding: 0 1.25rem; color: #fff; text-shadow: 0 4px 30px rgba(0,0,0,.7); }
        .fx-op__copy h1 { font-family: var(--font-display); font-size: clamp(2.8rem, 10vw, 7.5rem); line-height: .95; margin: 0; letter-spacing: -.01em; }
        .fx-op__ch { display: inline-block; white-space: pre; }
        .fx-op__lead { font-size: clamp(1.05rem, 2.4vw, 1.4rem); margin: 0 auto; max-width: 34rem; }
        .fx-op__sub { opacity: .8; margin: 0 auto; max-width: 34rem; }
        .fx-op__cta { justify-self: center; background: var(--accent); color: var(--accent-text); padding: .95rem 1.5rem; border-radius: 999px; text-decoration: none; font-weight: 700; text-shadow: none; box-shadow: 0 10px 40px color-mix(in oklab, var(--accent) 45%, transparent); }
        .fx-op__hint { position: absolute; z-index: 4; bottom: calc(9vh + 1rem); left: 50%; translate: -50% 0; color: rgba(255,255,255,.7); font-size: .8rem; letter-spacing: .08em; }
        @media (prefers-reduced-motion: reduce) { .fx-op__bar { display: none; } .fx-op__pic { transform: none !important; } }
      `}</style>
      <div className="fx-op__pic">{media ? <Media media={media} eager className="fx-fill" /> : null}</div>
      <Particles kind={particles} density={90} />
      {embers ? <Particles kind="embers" density={40} /> : null}
      <div className="fx-op__fog" aria-hidden="true" />
      <div className="fx-op__bar fx-op__bar--t" aria-hidden="true" />
      <div className="fx-op__bar fx-op__bar--b" aria-hidden="true" />
      <div className="fx-op__copy">
        <h1 aria-label={brand || title}>
          {chars.map((c, i) => (
            <span key={i} className="fx-op__ch" aria-hidden="true">
              {c}
            </span>
          ))}
        </h1>
        {brand && title ? <p className="fx-op__lead fx-op__rest">{title}</p> : null}
        {subtitle ? <p className="fx-op__sub fx-op__rest">{subtitle}</p> : null}
        <a className="fx-op__cta fx-op__rest" href={whatsappLink(`Olá! Vim pelo site${brand ? ` da ${brand}` : ""}.`)}>
          {cta}
        </a>
      </div>
      <span className="fx-op__hint fx-op__rest" aria-hidden="true">role para ver ↓</span>
    </div>
  );
}
