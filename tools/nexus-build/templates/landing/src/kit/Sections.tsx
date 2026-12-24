// Seções do kit. Cada uma tem a sua cena (gsap + ScrollTrigger) e funciona sem animação
// (prefers-reduced-motion) e no celular. O conteúdo vem do JSON do site.
import { Fragment, useRef, useState, type ReactNode } from "react";
import { WhatsAppIcon } from "../components/BrandIcons";
import { whatsappLink } from "../lib/site";
import { Media } from "./Media";
import { CustomSection } from "./Custom";
import Immersion from "./Immersion";
import Shop from "./Shop";
import Model3D from "./Model3D";
import { gsap, ScrollTrigger, useScene } from "./motion";
import type { Section, SiteSpec } from "./types";

type Of<T extends Section["type"]> = Extract<Section, { type: T }>;

function Head({ eyebrow, title, intro, center = false }: { eyebrow?: string; title: string; intro?: string; center?: boolean }) {
  return (
    <div className={`kit-head${center ? " kit-head--center" : ""}`}>
      {eyebrow && <p className="kit-eyebrow" data-anim="up">{eyebrow}</p>}
      <h2 data-anim="up">{title}</h2>
      {intro && <p className="kit-lead" data-anim="up">{intro}</p>}
    </div>
  );
}

/** Revela os elementos marcados com data-anim="up" ao entrar na tela (em sequência). */
function revealUp(root: HTMLElement) {
  const items = root.querySelectorAll<HTMLElement>("[data-anim='up']");
  if (!items.length) return;
  gsap.from(items, { y: 40, opacity: 0, duration: 0.9, ease: "power3.out", stagger: 0.08, scrollTrigger: { trigger: root, start: "top 80%" } });
}

function Cta({ spec, label, big = false }: { spec: SiteSpec; label?: string; big?: boolean }) {
  const wa = whatsappLink(spec.contact.whatsappMessage || `Olá! Vim pelo site da ${spec.brand.name}.`);
  if (!wa || !label) return null;
  return (
    <a className={`kit-btn${big ? " kit-btn--big" : ""}`} href={wa} target="_blank" rel="noopener noreferrer" data-anim="up">
      <WhatsAppIcon size={20} /> {label}
    </a>
  );
}

// o espaço fica FORA do bloco animado (dentro dele o navegador some com o espaço e as palavras grudam)
const words = (text: string) =>
  text.split(/\s+/).filter(Boolean).map((w, i, all) => (
    <Fragment key={i}>
      <span className="kit-word">
        <span>{w}</span>
      </span>
      {i < all.length - 1 ? " " : null}
    </Fragment>
  ));

// ---------- Hero com camadas (parallax + entrada + pin) ----------
function HeroLayers({ s, spec }: { s: Of<"hero-layers">; spec: SiteSpec }) {
  const ref = useRef<HTMLElement>(null);
  useScene(ref, (root) => {
    const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
    tl.from(root.querySelectorAll(".kit-word > span"), { yPercent: 110, duration: 1, stagger: 0.06 })
      .from(root.querySelectorAll("[data-anim='up']"), { y: 30, opacity: 0, duration: 0.8, stagger: 0.1 }, "-=0.5")
      .from(root.querySelector(".kit-hero__bg"), { scale: 1.25, duration: 1.8, ease: "power2.out" }, 0);
    gsap.timeline({ scrollTrigger: { trigger: root, start: "top top", end: "+=70%", scrub: true, pin: true } })
      .to(root.querySelector(".kit-hero__bg"), { yPercent: 12, scale: 1.08 }, 0)
      .to(root.querySelector(".kit-hero__fg"), { yPercent: -18 }, 0)
      .to(root.querySelector(".kit-hero__content"), { yPercent: -25, opacity: 0.35 }, 0);
  });
  return (
    <section ref={ref} id={s.id} className="kit-hero">
      <div className="kit-hero__bg"><Media media={s.background} eager /></div>
      {s.foreground?.src && <div className="kit-hero__fg"><Media media={s.foreground} eager /></div>}
      <div className="kit-hero__shade" />
      <div className="kit-hero__content">
        {s.eyebrow && <p className="kit-eyebrow" data-anim="up">{s.eyebrow}</p>}
        <h1 className="kit-hero__title">{words(s.title)}</h1>
        {s.subtitle && <p className="kit-lead" data-anim="up">{s.subtitle}</p>}
        <div className="kit-actions">
          <Cta spec={spec} label={s.cta} big />
          {s.secondary && <a className="kit-btn kit-btn--ghost" href={s.secondary.href} data-anim="up">{s.secondary.label}</a>}
        </div>
      </div>
      <a className="kit-scroll-hint" href={`#${spec.sections[1]?.id ?? s.id}`} aria-label="Rolar para baixo"><span /></a>
    </section>
  );
}

// ---------- Hero dividido (texto + mídia com parallax) ----------
function HeroSplit({ s, spec }: { s: Of<"hero-split">; spec: SiteSpec }) {
  const ref = useRef<HTMLElement>(null);
  useScene(ref, (root) => {
    gsap.timeline({ defaults: { ease: "power3.out" } })
      .from(root.querySelectorAll(".kit-word > span"), { yPercent: 110, duration: 1, stagger: 0.06 })
      .from(root.querySelectorAll("[data-anim='up']"), { y: 30, opacity: 0, duration: 0.8, stagger: 0.1 }, "-=0.5")
      .from(root.querySelector(".kit-split__media"), { clipPath: "inset(12% 12% 12% 12% round 24px)", duration: 1.4 }, 0);
    gsap.to(root.querySelector(".kit-split__media .kit-media"), { yPercent: 10, scale: 1.08, ease: "none", scrollTrigger: { trigger: root, start: "top top", end: "bottom top", scrub: true } });
  });
  return (
    <section ref={ref} id={s.id} className="kit-hero-split">
      <div className="kit-hero-split__text">
        {s.eyebrow && <p className="kit-eyebrow" data-anim="up">{s.eyebrow}</p>}
        <h1 className="kit-hero__title">{words(s.title)}</h1>
        {s.subtitle && <p className="kit-lead" data-anim="up">{s.subtitle}</p>}
        <div className="kit-actions">
          <Cta spec={spec} label={s.cta} big />
          {s.secondary && <a className="kit-btn kit-btn--ghost" href={s.secondary.href} data-anim="up">{s.secondary.label}</a>}
        </div>
      </div>
      <div className="kit-split__media"><Media media={s.media} eager /></div>
    </section>
  );
}

// ---------- História ao rolar (mídia fixa que troca a cada etapa) ----------
function ScrollStory({ s }: { s: Of<"scroll-story"> }) {
  const ref = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  useScene(ref, (root, mm) => {
    revealUp(root);
    const steps = root.querySelectorAll<HTMLElement>(".kit-story__step");
    steps.forEach((step, i) => {
      ScrollTrigger.create({ trigger: step, start: "top 60%", end: "bottom 40%", onToggle: (self) => self.isActive && setActive(i) });
      gsap.from(step.querySelectorAll("h3, p"), { y: 40, opacity: 0, stagger: 0.1, scrollTrigger: { trigger: step, start: "top 75%" } });
    });
    gsap.fromTo(root.querySelector(".kit-story__bar > span"), { scaleY: 0 }, { scaleY: 1, ease: "none", scrollTrigger: { trigger: root.querySelector(".kit-story__steps"), start: "top center", end: "bottom center", scrub: true } });
    void mm; // a foto ativa ganha um zoom lento pelo CSS (só ela; as escondidas não gastam quadro)
  }, [s.steps.length]);
  return (
    <section ref={ref} id={s.id} className="kit-section kit-story">
      <Head eyebrow={s.eyebrow} title={s.title} />
      <div className="kit-story__grid">
        <div className="kit-story__sticky" aria-hidden="true">
          {s.steps.map((st, i) => (
            <div key={i} className={`kit-story__frame${i === active ? " is-active" : ""}`}><Media media={st.media} /></div>
          ))}
          <div className="kit-story__count">{String(active + 1).padStart(2, "0")} / {String(s.steps.length).padStart(2, "0")}</div>
        </div>
        <div className="kit-story__steps">
          <div className="kit-story__bar"><span /></div>
          {s.steps.map((st, i) => (
            <article key={i} className="kit-story__step">
              <div className="kit-story__inline"><Media media={st.media} /></div>
              <span className="kit-story__num">{String(i + 1).padStart(2, "0")}</span>
              <h3>{st.title}</h3>
              <p>{st.text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------- Galeria horizontal (pin + rolagem lateral no computador; carrossel com encaixe no celular) ----------
function HorizontalGallery({ s }: { s: Of<"horizontal-gallery"> }) {
  const ref = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  // V51: poucos cards cabem na tela — vira fileira parada (sem prender a rolagem à toa)
  const few = s.items.length <= 3;
  const step = (dir: number) => {
    const v = viewport.current;
    const card = v?.querySelector<HTMLElement>(".kit-hgal__card");
    if (!v || !card) return;
    v.scrollBy({ left: dir * (card.offsetWidth + 16), behavior: "smooth" });
  };
  const onScroll = () => {
    const v = viewport.current;
    const card = v?.querySelector<HTMLElement>(".kit-hgal__card");
    if (v && card) setActive(Math.min(s.items.length - 1, Math.round(v.scrollLeft / (card.offsetWidth + 16))));
  };
  // arrastar com o mouse também (no celular o dedo já arrasta)
  const drag = useRef<{ x: number; left: number } | null>(null);
  useScene(ref, (root, mm) => {
    revealUp(root);
    const track = root.querySelector<HTMLElement>(".kit-hgal__track");
    if (!track || few) return;
    mm.add("(min-width: 900px)", () => {
      const distance = () => Math.max(0, track.scrollWidth - window.innerWidth + 64);
      // um único movimento ligado à rolagem (scrub curto, sem escalar cada foto a cada quadro)
      gsap.to(track, {
        x: () => -distance(),
        ease: "none",
        scrollTrigger: { trigger: root.querySelector(".kit-hgal__pin"), start: "top top", end: () => `+=${Math.max(distance(), window.innerHeight * 0.5)}`, scrub: 0.6, pin: true, anticipatePin: 1, fastScrollEnd: true, invalidateOnRefresh: true },
      });
    });
    // no celular é um carrossel de arrastar com encaixe: sem animação por cima (ela brigava com o arraste)
  }, [s.items.length]);
  return (
    <section ref={ref} id={s.id} className={`kit-hgal${few ? " kit-hgal--few" : ""}`}>
      <div className="kit-hgal__pin">
        <div className="kit-section kit-hgal__head"><Head eyebrow={s.eyebrow} title={s.title} intro={s.intro} /></div>
        <div
          className="kit-hgal__viewport"
          ref={viewport}
          onScroll={onScroll}
          onPointerDown={(e) => {
            if (e.pointerType !== "mouse" || !viewport.current) return;
            drag.current = { x: e.clientX, left: viewport.current.scrollLeft };
          }}
          onPointerMove={(e) => {
            if (!drag.current || !viewport.current) return;
            viewport.current.scrollLeft = drag.current.left - (e.clientX - drag.current.x);
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerLeave={() => (drag.current = null)}
        >
          <div className="kit-hgal__track">
            {s.items.map((it, i) => (
              <article key={i} className="kit-hgal__card">
                <div className="kit-hgal__img"><Media media={it.media} /></div>
                <div className="kit-hgal__body">
                  {it.tag && <span className="kit-tag">{it.tag}</span>}
                  <h3>{it.title}</h3>
                  {it.text && <p>{it.text}</p>}
                </div>
              </article>
            ))}
          </div>
        </div>
        {s.items.length > 1 && (
          <div className="kit-hgal__nav" aria-label="Navegar no carrossel">
            <button type="button" onClick={() => step(-1)} disabled={active === 0} aria-label="Anterior">‹</button>
            <span className="kit-hgal__dots">
              {s.items.map((_, i) => <i key={i} className={i === active ? "is-on" : ""} />)}
            </span>
            <button type="button" onClick={() => step(1)} disabled={active >= s.items.length - 1} aria-label="Próximo">›</button>
          </div>
        )}
      </div>
    </section>
  );
}

// ---------- Grade de diferenciais (entrada em sequência + brilho ao passar o mouse) ----------
function FeatureGrid({ s }: { s: Of<"feature-grid"> }) {
  const ref = useRef<HTMLElement>(null);
  useScene(ref, (root) => {
    revealUp(root);
    gsap.from(root.querySelectorAll(".kit-card"), { y: 60, opacity: 0, rotateX: -8, duration: 0.9, ease: "power3.out", stagger: 0.1, scrollTrigger: { trigger: root.querySelector(".kit-grid"), start: "top 85%" } });
  }, [s.items.length]);
  return (
    <section ref={ref} id={s.id} className="kit-section">
      <Head eyebrow={s.eyebrow} title={s.title} intro={s.intro} />
      <div className="kit-grid">
        {s.items.map((it, i) => (
          <article key={i} className="kit-card">
            <span className="kit-card__num">{String(i + 1).padStart(2, "0")}</span>
            <h3>{it.title}</h3>
            <p>{it.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

// ---------- Texto + mídia (revelação em máscara + parallax) ----------
function SplitMedia({ s }: { s: Of<"split-media"> }) {
  const ref = useRef<HTMLElement>(null);
  useScene(ref, (root) => {
    revealUp(root);
    gsap.fromTo(root.querySelector(".kit-split__media"), { clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0% 0)", duration: 1.3, ease: "power3.inOut", scrollTrigger: { trigger: root, start: "top 75%" } });
    gsap.fromTo(root.querySelector(".kit-split__media .kit-media"), { yPercent: -8, scale: 1.12 }, { yPercent: 8, scale: 1.12, ease: "none", scrollTrigger: { trigger: root, start: "top bottom", end: "bottom top", scrub: true } });
  });
  return (
    <section ref={ref} id={s.id} className={`kit-section kit-split${s.reverse ? " kit-split--rev" : ""}`}>
      <div className="kit-split__text">
        {s.eyebrow && <p className="kit-eyebrow" data-anim="up">{s.eyebrow}</p>}
        <h2 data-anim="up">{s.title}</h2>
        <p className="kit-lead" data-anim="up">{s.text}</p>
        {s.bullets?.length ? (
          <ul className="kit-bullets">
            {s.bullets.map((b, i) => <li key={i} data-anim="up">{b}</li>)}
          </ul>
        ) : null}
      </div>
      <div className="kit-split__media"><Media media={s.media} /></div>
    </section>
  );
}

// ---------- Frase que acende palavra por palavra ao rolar ----------
function TextReveal({ s }: { s: Of<"text-reveal"> }) {
  const ref = useRef<HTMLElement>(null);
  useScene(ref, (root) => {
    gsap.fromTo(root.querySelectorAll(".kit-word > span"), { opacity: 0.15 }, { opacity: 1, stagger: 0.08, ease: "none", scrollTrigger: { trigger: root, start: "top 75%", end: "bottom 45%", scrub: true } });
  });
  return (
    <section ref={ref} id={s.id} className="kit-section kit-reveal-text">
      <p>{words(s.text)}</p>
    </section>
  );
}

// ---------- Processo (linha que se desenha ao rolar) ----------
function Process({ s }: { s: Of<"process"> }) {
  const ref = useRef<HTMLElement>(null);
  useScene(ref, (root) => {
    revealUp(root);
    gsap.fromTo(root.querySelector(".kit-process__line > span"), { scaleY: 0 }, { scaleY: 1, ease: "none", scrollTrigger: { trigger: root.querySelector(".kit-process__list"), start: "top 70%", end: "bottom 60%", scrub: true } });
    root.querySelectorAll(".kit-process__item").forEach((el) =>
      gsap.from(el, { x: 40, opacity: 0, duration: 0.8, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 80%" } }),
    );
  }, [s.steps.length]);
  return (
    <section ref={ref} id={s.id} className="kit-section kit-process">
      <Head eyebrow={s.eyebrow} title={s.title} />
      <ol className="kit-process__list">
        <div className="kit-process__line" aria-hidden="true"><span /></div>
        {s.steps.map((st, i) => (
          <li key={i} className="kit-process__item">
            <span className="kit-process__dot">{i + 1}</span>
            <div>
              <h3>{st.title}</h3>
              <p>{st.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Marquee({ s }: { s: Of<"marquee"> }) {
  const row = [...s.items, ...s.items];
  return (
    <section id={s.id} className="kit-marquee" aria-label={s.items.join(", ")}>
      <div className="kit-marquee__track" aria-hidden="true">
        {row.map((t, i) => <span key={i}>{t}<i>✦</i></span>)}
      </div>
    </section>
  );
}

function Faq({ s }: { s: Of<"faq"> }) {
  const ref = useRef<HTMLElement>(null);
  useScene(ref, (root) => revealUp(root));
  return (
    <section ref={ref} id={s.id} className="kit-section kit-faq">
      <Head title={s.title} />
      {s.items.map((it, i) => (
        <details key={i} className="kit-faq__item" data-anim="up">
          <summary>{it.q}</summary>
          <p>{it.a}</p>
        </details>
      ))}
    </section>
  );
}

function CtaBand({ s, spec }: { s: Of<"cta-band">; spec: SiteSpec }) {
  const ref = useRef<HTMLElement>(null);
  useScene(ref, (root) => {
    revealUp(root);
    gsap.fromTo(root, { backgroundPosition: "0% 50%" }, { backgroundPosition: "100% 50%", ease: "none", scrollTrigger: { trigger: root, start: "top bottom", end: "bottom top", scrub: true } });
  });
  return (
    <section ref={ref} id={s.id} className="kit-band">
      <h2 data-anim="up">{s.title}</h2>
      {s.text && <p className="kit-lead" data-anim="up">{s.text}</p>}
      <Cta spec={spec} label={s.cta} big />
    </section>
  );
}

/** Pedido pelo WhatsApp: a pessoa preenche e a mensagem já vai pronta (sem servidor, sem dado guardado). */
function Contact({ s, spec }: { s: Of<"contact">; spec: SiteSpec }) {
  const ref = useRef<HTMLElement>(null);
  useScene(ref, (root) => revealUp(root));
  const [nome, setNome] = useState("");
  const [opcao, setOpcao] = useState(s.options?.[0] ?? "");
  const [msg, setMsg] = useState("");
  const text = [`Olá! Vim pelo site da ${spec.brand.name}.`, nome && `Meu nome é ${nome}.`, opcao && `Tenho interesse em: ${opcao}.`, msg].filter(Boolean).join(" ");
  const wa = whatsappLink(text);
  return (
    <section ref={ref} id={s.id} className="kit-section kit-contact">
      <Head eyebrow={s.eyebrow} title={s.title} intro={s.text} center />
      {wa ? (
        <form className="kit-form" onSubmit={(e) => { e.preventDefault(); window.open(wa, "_blank", "noopener"); }} data-anim="up">
          <label>Seu nome<input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" /></label>
          {s.options?.length ? (
            <label>Assunto
              <select value={opcao} onChange={(e) => setOpcao(e.target.value)}>
                {s.options.map((o) => <option key={o}>{o}</option>)}
              </select>
            </label>
          ) : null}
          <label>Mensagem<textarea rows={4} value={msg} onChange={(e) => setMsg(e.target.value)} /></label>
          <button className="kit-btn kit-btn--big" type="submit"><WhatsAppIcon size={20} /> Enviar pelo WhatsApp</button>
          <small>Você confere e envia a mensagem no seu WhatsApp.</small>
        </form>
      ) : (
        <p className="kit-lead">Contato em breve.</p>
      )}
    </section>
  );
}

function Location({ s }: { s: Of<"location"> }) {
  const ref = useRef<HTMLElement>(null);
  useScene(ref, (root) => revealUp(root));
  return (
    <section ref={ref} id={s.id} className="kit-section kit-location">
      <Head title={s.title} />
      <p className="kit-lead" data-anim="up">{s.address}</p>
      {s.hours && <p data-anim="up">{s.hours}</p>}
      {s.mapsUrl && <a className="kit-btn kit-btn--ghost" href={s.mapsUrl} target="_blank" rel="noopener noreferrer" data-anim="up">Abrir no mapa</a>}
    </section>
  );
}

export function RenderSection({ s, spec }: { s: Section; spec: SiteSpec }): ReactNode {
  switch (s.type) {
    case "hero-layers": return <HeroLayers s={s} spec={spec} />;
    case "hero-split": return <HeroSplit s={s} spec={spec} />;
    case "scroll-story": return <ScrollStory s={s} />;
    case "horizontal-gallery": return <HorizontalGallery s={s} />;
    case "feature-grid": return <FeatureGrid s={s} />;
    case "split-media": return <SplitMedia s={s} />;
    case "text-reveal": return <TextReveal s={s} />;
    case "process": return <Process s={s} />;
    case "marquee": return <Marquee s={s} />;
    case "faq": return <Faq s={s} />;
    case "cta-band": return <CtaBand s={s} spec={spec} />;
    case "contact": return <Contact s={s} spec={spec} />;
    case "location": return <Location s={s} />;
    case "immersion": return <Immersion id={s.id} eyebrow={s.eyebrow} title={s.title} subtitle={s.subtitle} result={s.result} stages={s.stages} items={s.items} />;
    case "model3d": return <Model3D id={s.id} eyebrow={s.eyebrow} title={s.title} text={s.text} model={s.model} points={s.points} />;
    case "shop": return <Shop id={s.id} eyebrow={s.eyebrow} title={s.title} intro={s.intro} items={s.items} brand={spec.brand.name} />;
    case "custom": return <CustomSection id={s.id} component={s.component} props={s.props} />;
    default: return null;
  }
}
