// Modo Turbo: modelos fracos trabalhando em equipe para chegar perto de um modelo forte.
// Planeja em passos curtos → faz cada passo no modelo certo → outro modelo confere → junta tudo.
// Pedido curto e de um passo só: "melhor de 3" (três respostas e uma escolhida).
// O Claude do Puter (se o PUTER_API_KEY existir) entra só no plano, na conferência e no final.
// Teto de 8 chamadas por pedido.
import { parsePick, parsePlan, parseReview } from "./study";

type Msg = { role: string; content: any };
type Target = { provider_slug: string; model_id: string };
const MAX_CALLS = 8;

const PLANNER = `Você planeja trabalhos para uma equipe de IAs. Quebre o pedido em 1 a 4 passos curtos e objetivos, na ordem.
Responda SÓ com JSON: [{"titulo":"...","tarefa":"o que fazer, bem específico","tipo":"code|reasoning|research|chat"}]
Pedido simples = 1 passo. Não invente coisas que o pedido não pede.`;
const REVIEWER = `Você confere o trabalho de outra IA. Compare a resposta com o pedido e o passo.
Responda SÓ com JSON: {"ok":true} se está correto e completo, ou {"ok":false,"falta":"o que está errado ou faltando, bem específico"}.
Seja rigoroso com erros de fato, de código e partes faltando; ignore detalhes de estilo.`;

export async function runTurbo(
  db: any,
  input: { system: string; past: Msg[]; current: Msg; userText: string; specialty: any; targets: Target[] },
) {
  const { runGateway } = await import("./gateway");
  const claude: Target[] = process.env.PUTER_API_KEY
    ? [{ provider_slug: "puter", model_id: process.env.PUTER_SKILL_MODEL?.trim() || "claude-sonnet-5" }]
    : [];
  let calls = 0;
  let last: any = null;
  const call = async (messages: Msg[], opts: { specialty?: any; targets?: Target[]; temperature?: number }) => {
    calls++;
    const r = await runGateway(
      db,
      { messages: messages as any, temperature: opts.temperature ?? 0.5, max_tokens: 4096 },
      { specialty: opts.specialty, targets: opts.targets },
    );
    if (r.ok) last = r;
    return r;
  };
  const base = [{ role: "system", content: input.system }, ...input.past];
  const pedido = input.userText.slice(0, 6000);

  // 1. plano
  const p = await call(
    [
      { role: "system", content: PLANNER },
      { role: "user", content: pedido },
    ],
    { specialty: "reasoning", targets: claude, temperature: 0.2 },
  );
  const steps = p.ok ? parsePlan(p.text) : [];

  // 2a. pedido curto de um passo: melhor de 3
  if (steps.length <= 1 && pedido.length < 600) {
    const tries = await Promise.all(
      [0.3, 0.7, 1].map((t) => call([...base, input.current], { specialty: input.specialty, targets: input.targets, temperature: t })),
    );
    const ok = tries.filter((t) => t.ok) as any[];
    if (!ok.length) return { ok: false as const, error: "nenhum provedor respondeu", calls };
    if (ok.length === 1) return done(ok[0].text, ["Resposta direta"]);
    const j = await call(
      [
        { role: "system", content: "Você escolhe a melhor resposta para o pedido. Responda só com o número da melhor (1, 2 ou 3)." },
        {
          role: "user",
          content: `Pedido:\n${pedido}\n\n${ok.map((t, i) => `Resposta ${i + 1}:\n${String(t.text).slice(0, 4000)}`).join("\n\n")}`,
        },
      ],
      { specialty: "reasoning", targets: claude, temperature: 0 },
    );
    const pick = j.ok ? parsePick(j.text, ok.length) : 0;
    return done(ok[pick].text, [`Melhor de ${ok.length}`], ok[pick]);
  }

  // 2b. passos, cada um conferido por outra IA
  const plan = steps.length ? steps : [{ titulo: "Resposta", tarefa: pedido, tipo: "chat" }];
  const results: { titulo: string; texto: string }[] = [];
  for (const [i, s] of plan.entries()) {
    if (calls >= MAX_CALLS - 1) break;
    const ctx = results.map((r) => `### ${r.titulo}\n${r.texto.slice(0, 5000)}`).join("\n\n");
    const ask = (extra = "") => [
      ...base,
      input.current,
      {
        role: "user",
        content: `Agora faça só o passo ${i + 1} de ${plan.length}: ${s.tarefa}${ctx ? `\n\nO que já foi feito:\n${ctx}` : ""}${extra}`,
      },
    ];
    let r = await call(ask(), { specialty: s.tipo, targets: input.targets });
    if (!r.ok) continue;
    if (calls < MAX_CALLS - 2) {
      const rv = await call(
        [
          { role: "system", content: REVIEWER },
          { role: "user", content: `Pedido:\n${pedido}\n\nPasso: ${s.tarefa}\n\nResposta:\n${String(r.text).slice(0, 8000)}` },
        ],
        { specialty: "reasoning", targets: claude, temperature: 0 },
      );
      const v = rv.ok ? parseReview(rv.text) : { ok: true, falta: "" };
      if (!v.ok && calls < MAX_CALLS - 1) {
        const fix = await call(ask(`\n\nUma revisão encontrou isto para corrigir: ${v.falta}\nRefaça o passo já corrigido.`), {
          specialty: s.tipo,
          targets: input.targets,
        });
        if (fix.ok) r = fix;
      }
    }
    results.push({ titulo: s.titulo, texto: String((r as any).text) });
  }
  if (!results.length) return { ok: false as const, error: "nenhum passo deu certo", calls };
  if (results.length === 1 || calls >= MAX_CALLS) return done(results.map((r) => r.texto).join("\n\n"), plan.map((s) => s.titulo));

  // 3. junta tudo numa resposta final
  const f = await call(
    [
      ...base,
      input.current,
      {
        role: "user",
        content: `Junte o trabalho abaixo numa resposta final completa, clara e sem repetição, para o pedido original:\n\n${results
          .map((r) => `### ${r.titulo}\n${r.texto.slice(0, 6000)}`)
          .join("\n\n")}`,
      },
    ],
    { specialty: input.specialty, targets: claude.length ? claude : input.targets, temperature: 0.3 },
  );
  return done(f.ok ? f.text : results.map((r) => r.texto).join("\n\n"), plan.map((s) => s.titulo));

  function done(text: string, titles: string[], from: any = last) {
    return {
      ok: true as const,
      text,
      provider_slug: from?.provider_slug ?? "turbo",
      provider_name: from?.provider_name ?? "Modo Turbo",
      model: from?.model ?? "turbo",
      latency_ms: 0,
      attempts: calls,
      turbo: { calls, steps: titles },
    };
  }
}
