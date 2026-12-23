// V46 — página pública de assinatura do contrato (link enviado ao cliente).
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { contractSign, contractView } from "@/lib/nexus/contract-sign.functions";

export const Route = createFileRoute("/assinar/$token")({
  head: () => ({ meta: [{ title: "Assinar contrato" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: SignPage,
});

type View = Awaited<ReturnType<typeof contractView>>;

function SignPage() {
  const { token } = Route.useParams();
  const [v, setV] = useState<View | null>(null);
  const [err, setErr] = useState("");
  const [name, setName] = useState("");
  const [doc, setDoc] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const strokes = useRef<[number, number][][]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    contractView({ data: { token } }).then(setV, (e) => setErr(String(e?.message ?? e)));
  }, [token]);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    const fit = () => {
      const r = c.getBoundingClientRect();
      c.width = r.width * devicePixelRatio;
      c.height = r.height * devicePixelRatio;
      g.scale(devicePixelRatio, devicePixelRatio);
      g.lineWidth = 2.2;
      g.lineCap = "round";
      g.strokeStyle = "#1a1a5e";
      strokes.current = [];
      setDrawn(false);
    };
    fit();
    let cur: [number, number][] | null = null;
    const pt = (e: PointerEvent): [number, number] => {
      const r = c.getBoundingClientRect();
      return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
    };
    const down = (e: PointerEvent) => {
      c.setPointerCapture(e.pointerId);
      cur = [pt(e)];
      strokes.current.push(cur);
    };
    const move = (e: PointerEvent) => {
      if (!cur) return;
      const p = pt(e);
      const last = cur[cur.length - 1]!;
      if (cur.length < 800) cur.push(p);
      const r = c.getBoundingClientRect();
      g.beginPath();
      g.moveTo(last[0] * r.width, last[1] * r.height);
      g.lineTo(p[0] * r.width, p[1] * r.height);
      g.stroke();
      setDrawn(true);
    };
    const up = () => (cur = null);
    c.addEventListener("pointerdown", down);
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    return () => {
      c.removeEventListener("pointerdown", down);
      c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", up);
      c.removeEventListener("pointercancel", up);
    };
  }, [v]);

  const clear = () => {
    const c = canvas.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    strokes.current = [];
    setDrawn(false);
  };
  const submit = async () => {
    if (!v || !v.found) return;
    setBusy(true);
    setErr("");
    try {
      const r = await contractSign({ data: { token, name, doc, sha256: v.sha256, strokes: strokes.current.filter((s) => s.length > 1).slice(0, 60), agree: true } });
      setDone(r.signedAt);
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const box = "min-h-dvh bg-[#f5f4f0] px-4 py-8 text-[#1b1b1f]";
  if (err && !v) return <main className={box}><p className="mx-auto max-w-2xl">{err}</p></main>;
  if (!v) return <main className={box}><p className="mx-auto max-w-2xl">Carregando o contrato…</p></main>;
  if (!v.found) return <main className={box}><p className="mx-auto max-w-2xl">Contrato não encontrado ou cancelado.</p></main>;
  const signed = done ?? (v.status === "assinado" ? v.signedAt : null);
  return (
    <main className={box}>
      <div className="mx-auto max-w-2xl space-y-5">
        <h1 className="text-2xl font-bold">Contrato para assinatura</h1>
        <p className="text-sm text-[#555]">Confira o texto inteiro antes de assinar. Código de conferência: <code className="break-all">{v.sha256}</code></p>
        <article className="max-h-[55vh] overflow-auto whitespace-pre-wrap rounded-xl border border-[#ddd] bg-white p-4 text-[14px] leading-relaxed" tabIndex={0} aria-label="Texto do contrato">{v.body}</article>
        {signed ? (
          <p className="rounded-xl border border-[#2e7d32] bg-[#e8f5e9] p-4 font-semibold text-[#1b5e20]" role="status">
            Contrato assinado em {new Date(signed).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}. Obrigado!
          </p>
        ) : (
          <section className="space-y-3 rounded-xl border border-[#ddd] bg-white p-4">
            <label className="block text-sm">Nome completo de quem assina
              <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className="mt-1 w-full rounded-lg border border-[#ccc] px-3 py-2.5 text-base" />
            </label>
            <label className="block text-sm">CPF ou CNPJ (opcional)
              <input value={doc} onChange={(e) => setDoc(e.target.value)} inputMode="numeric" className="mt-1 w-full rounded-lg border border-[#ccc] px-3 py-2.5 text-base" />
            </label>
            <div>
              <p className="mb-1 text-sm">Assine com o dedo (ou o mouse) no quadro:</p>
              <canvas ref={canvas} className="h-40 w-full touch-none rounded-lg border-2 border-dashed border-[#999] bg-[#fafafa]" aria-label="Quadro de assinatura" />
              <button type="button" onClick={clear} className="mt-1 text-sm text-[#555] underline">Limpar assinatura</button>
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 size-4" />
              Li e concordo com o contrato acima e aceito assinar eletronicamente.
            </label>
            {err ? <p className="text-sm text-[#b71c1c]" role="alert">{err}</p> : null}
            <button type="button" onClick={submit} disabled={busy || !agree || name.trim().length < 3 || !drawn} className="w-full rounded-xl bg-[#1b1b1f] px-4 py-3 text-base font-semibold text-white disabled:opacity-40">
              {busy ? "Registrando…" : "Assinar contrato"}
            </button>
            <p className="text-xs text-[#666]">Ao assinar, registramos data e hora, o endereço de rede e o aparelho usado, junto com o código de conferência do texto.</p>
          </section>
        )}
      </div>
    </main>
  );
}
