// V59 — Loja na própria página: o visitante monta o pedido (carrinho) e envia pelo WhatsApp do cliente.
// Preço só aparece se o cliente informou. Sem WhatsApp, o pedido vira demonstração (avisado na tela).
import { useEffect, useMemo, useState } from "react";
import { WhatsAppIcon } from "../components/BrandIcons";
import { whatsappLink } from "../lib/site";
import type { Media } from "./types";

export type ShopItem = { name: string; text?: string; price?: string; media?: Media };
type Props = { id: string; eyebrow?: string; title: string; intro?: string; items: ShopItem[]; brand: string };

const money = (p?: string) => {
  const v = Number(String(p ?? "").replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
  return Number.isFinite(v) && v > 0 ? v : null;
};
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function Shop({ id, eyebrow, title, intro, items, brand }: Props) {
  const key = `kit-cart-${id}`;
  const [cart, setCart] = useState<Record<number, number>>(() => {
    try { return JSON.parse(localStorage.getItem(key) || "{}"); } catch { return {}; }
  });
  const [open, setOpen] = useState(false);
  const [demo, setDemo] = useState(false);
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(cart)); } catch { /* sem armazenamento: carrinho só nesta visita */ } }, [cart, key]);
  const lines = useMemo(() => Object.entries(cart).filter(([, q]) => q > 0).map(([i, q]) => ({ it: items[Number(i)], q })).filter((l) => l.it), [cart, items]);
  const count = lines.reduce((s, l) => s + l.q, 0);
  const priced = lines.every((l) => money(l.it.price) !== null);
  const total = priced ? lines.reduce((s, l) => s + l.q * (money(l.it.price) ?? 0), 0) : null;
  const add = (i: number, d = 1) => setCart((c) => ({ ...c, [i]: Math.max(0, (c[i] ?? 0) + d) }));
  const message = [`Olá! Quero fazer este pedido na ${brand}:`, ...lines.map((l) => `• ${l.q}x ${l.it.name}${l.it.price ? ` (${l.it.price})` : ""}`), total !== null ? `Total: ${brl(total)}` : "", "Pode confirmar disponibilidade e entrega?"].filter(Boolean).join("\n");
  const wa = whatsappLink(message);

  return (
    <section id={id} className="kit-section kit-shop">
      <div className="kit-head">
        {eyebrow && <p className="kit-eyebrow">{eyebrow}</p>}
        <h2>{title}</h2>
        {intro && <p className="kit-lead">{intro}</p>}
      </div>
      <div className="kit-shop__grid">
        {items.map((it, i) => (
          <article key={i} className="kit-shop__card" style={{ ["--r" as string]: `${[-1.4, 1.1, -0.6, 1.5][i % 4]}deg` }}>
            {it.media?.src ? <img src={it.media.src} alt={it.media.alt || it.name} loading="lazy" /> : <div className="kit-media--empty kit-shop__ph" />}
            <h3>{it.name}</h3>
            {it.text && <p>{it.text}</p>}
            <div className="kit-shop__buy">
              <span className="kit-shop__price">{it.price || "Sob consulta"}</span>
              <button type="button" className="kit-btn" onClick={() => add(i)} aria-label={`Adicionar ${it.name} ao pedido`}>
                {cart[i] ? `No pedido (${cart[i]})` : "Adicionar"}
              </button>
            </div>
          </article>
        ))}
      </div>
      <button type="button" className={`kit-shop__fab${count ? " is-on" : ""}`} onClick={() => setOpen(true)} aria-label="Ver pedido">
        Pedido <b>{count}</b>
      </button>
      <div className={`kit-shop__shade${open ? " is-open" : ""}`} onClick={() => setOpen(false)} />
      <aside className={`kit-shop__drawer${open ? " is-open" : ""}`} aria-label="Seu pedido" aria-hidden={!open}>
        <header><b>Seu pedido</b><button type="button" onClick={() => setOpen(false)} aria-label="Fechar pedido">Fechar</button></header>
        <div className="kit-shop__lines">
          {lines.length ? lines.map((l) => {
            const i = items.indexOf(l.it);
            return (
              <div key={i} className="kit-shop__line">
                <div><b>{l.it.name}</b>{l.it.price && <small>{l.it.price}</small>}</div>
                <div className="kit-shop__qty">
                  <button type="button" onClick={() => add(i, -1)} aria-label="Menos">−</button>{l.q}<button type="button" onClick={() => add(i)} aria-label="Mais">+</button>
                </div>
              </div>
            );
          }) : <p>Seu pedido está vazio.</p>}
        </div>
        <footer>
          {total !== null && lines.length > 0 && <div className="kit-shop__total"><span>Total</span><b>{brl(total)}</b></div>}
          {wa ? (
            <a className={`kit-btn kit-btn--big${lines.length ? "" : " is-off"}`} href={lines.length ? wa : undefined} target="_blank" rel="noopener noreferrer"><WhatsAppIcon size={20} /> Enviar pedido pelo WhatsApp</a>
          ) : (
            <button type="button" className="kit-btn kit-btn--big" disabled={!lines.length} onClick={() => setDemo(true)}>Finalizar pedido</button>
          )}
          <small>{wa ? "Você confere e envia a mensagem no seu WhatsApp. O pagamento é combinado com a loja." : ""}</small>
        </footer>
      </aside>
      {demo && (
        <div className="kit-shop__demo" role="dialog" aria-modal="true">
          <div><h3>Pedido de demonstração</h3><p>Este site é um protótipo: o pedido não foi enviado e nenhum pagamento foi feito.</p><button type="button" className="kit-btn" onClick={() => setDemo(false)}>Ok</button></div>
        </div>
      )}
    </section>
  );
}
