// Modo livre da Nexus (V41): para o que não é site nem sistema (app, jogo, ferramenta, editor, simulador...).
// A IA DESENHA o projeto em peças pequenas; a Nexus confere o desenho, manda construir UMA peça por vez,
// compila e roda os testes de cada peça antes da próxima e, no fim, usa o projeto como uma pessoa
// (roteiro de uso escrito no desenho). O que passa em tudo vira peça aprendida.
import fs from "node:fs";
import path from "node:path";
import { parseJson } from "./engine.mjs";

export const FREE_KINDS = ["app", "jogo", "ferramenta", "editor", "painel", "simulador", "outro"];
export const FREE_FONTS = ["Inter", "Manrope", "Plus Jakarta Sans", "DM Sans", "Space Grotesk", "Outfit", "Sora", "Nunito", "Poppins", "Press Start 2P", "JetBrains Mono"];
const STEP_DO = ["click", "fill", "press", "expect", "expectNot", "wait"];
const ID = /^[a-z][a-z0-9_]{1,30}$/;
const FILE = /^src\/(?!main\.tsx$)[A-Za-z0-9_\-/.]{1,80}\.(ts|tsx|css)$/;
const str = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const pascal = (id) => id.split("_").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join("");

export function blueprintGuide() {
  return [
    "Você é o arquiteto de software de um estúdio premiado. Desenhe o projeto do cliente em PEÇAS pequenas que uma IA vai escrever UMA POR VEZ; cada peça é compilada e testada antes da próxima.",
    "Stack fixa: Vite + React 18 + TypeScript, CSS próprio (sem biblioteca de UI), canvas 2D para jogos/desenho, Web APIs do navegador. Sem servidor e sem banco: se precisar guardar, use localStorage (storage: \"navegador\").",
    "Responda SÓ com o JSON:",
    `{"name":"","summary":"2 frases","kind":"${FREE_KINDS.join("|")}","theme":{"mode":"dark|light","accent":"#hex","font":"${FREE_FONTS.join("|")}"},"storage":"nenhum|navegador","pieces":[{"id":"regras_jogo","title":"Regras do jogo","does":"o que faz, entradas e saídas, sem React","files":["src/game/rules.ts","src/game/rules.test.ts"],"depends":[],"test":"unit"}],"acceptance":[{"name":"Começar e marcar um ponto","steps":[{"do":"click","text":"Começar"},{"do":"expect","text":"Pontos: 0"}]}]}`,
    "",
    "PEÇAS (2 a 12):",
    "- Separe a LÓGICA (funções puras em .ts, test: \"unit\", com arquivo .test.ts do lado testando os casos importantes) da INTERFACE (.tsx, test: \"browser\").",
    "- Cada peça: 1 a 4 arquivos dentro de src/, nenhum arquivo em duas peças. \"depends\" lista as peças que ela usa (têm de vir antes).",
    "- A ÚLTIMA peça tem id \"app\" e contém src/App.tsx (monta tudo). Não mexa em src/main.tsx.",
    "- \"does\" é o contrato: nomes das funções/componentes exportados e o que recebem e devolvem. A peça seguinte só conhece isso.",
    "",
    "ROTEIRO DE USO (acceptance, 1 a 6 roteiros): o que uma pessoa faz para provar que funciona, no celular e no computador.",
    `- Passos: {"do":"click","text":"texto do botão/link"} | {"do":"click","label":"aria-label"} | {"do":"fill","label":"rótulo do campo","value":"..."} | {"do":"press","key":"Enter|ArrowUp|Space|..."} | {"do":"expect","text":"texto que aparece"} | {"do":"expectNot","text":"..."} | {"do":"wait","ms":500}.`,
    "- Use textos que EXISTEM na interface que você desenhou. Todo roteiro termina com pelo menos um expect.",
    "",
    "Qualidade: visual de produto premium (não protótipo), funciona no celular com toque e no computador com teclado, rótulos e aria-label nos controles, sem travar (nada de loop pesado; animação só com transform/opacity ou canvas com requestAnimationFrame que para quando sai da tela).",
  ].join("\n");
}

/** Confere o desenho. Retorna o desenho limpo (peças em ordem de construção) e os erros para a IA refazer. */
export function validateBlueprint(raw) {
  const errors = [];
  if (!raw || typeof raw !== "object") return { bp: null, errors: ["A resposta não é um JSON de objeto."] };
  const t0 = raw.theme ?? {};
  const bp = {
    name: str(raw.name, 60) || "Projeto",
    summary: str(raw.summary, 400),
    kind: FREE_KINDS.includes(raw.kind) ? raw.kind : "outro",
    theme: {
      mode: t0.mode === "light" ? "light" : "dark",
      accent: /^#[0-9a-f]{6}$/i.test(String(t0.accent ?? "")) ? t0.accent : "#6d5efc",
      font: FREE_FONTS.includes(t0.font) ? t0.font : "Inter",
    },
    storage: raw.storage === "navegador" ? "navegador" : "nenhum",
    pieces: [],
    acceptance: [],
  };
  const owner = new Map();
  const ids = new Set();
  for (const [i, p0] of (Array.isArray(raw.pieces) ? raw.pieces : []).slice(0, 12).entries()) {
    const w = `pieces[${i}]`;
    const id = str(p0?.id, 31).toLowerCase();
    if (!ID.test(id) || ids.has(id)) {
      errors.push(`${w}: id "${p0?.id}" inválido ou repetido (minúsculas, _, até 31).`);
      continue;
    }
    ids.add(id);
    const files = [...new Set((Array.isArray(p0?.files) ? p0.files : []).map((f) => String(f).trim()))].slice(0, 4);
    const okFiles = [];
    for (const f of files) {
      if (!FILE.test(f) || f.includes("..")) errors.push(`${w}: arquivo "${f}" inválido (tem que estar em src/, .ts/.tsx/.css, e não pode ser src/main.tsx).`);
      else if (owner.has(f)) errors.push(`${w}: o arquivo ${f} já é da peça ${owner.get(f)}.`);
      else {
        owner.set(f, id);
        okFiles.push(f);
      }
    }
    if (!okFiles.length) errors.push(`${w}: precisa de pelo menos 1 arquivo.`);
    const test = p0?.test === "unit" ? "unit" : "browser";
    if (test === "unit" && !okFiles.some((f) => /\.test\.tsx?$/.test(f))) errors.push(`${w}: test "unit" precisa de um arquivo .test.ts na peça.`);
    const does = str(p0?.does, 900);
    if (does.length < 20) errors.push(`${w}: "does" precisa descrever o contrato (o que exporta, recebe e devolve).`);
    bp.pieces.push({ id, title: str(p0?.title, 60) || id, does, files: okFiles, depends: (Array.isArray(p0?.depends) ? p0.depends : []).map((d) => String(d)), test });
  }
  for (const p of bp.pieces) {
    const bad = p.depends.filter((d) => !ids.has(d) || d === p.id);
    if (bad.length) errors.push(`peça ${p.id}: depends com peça que não existe (${bad.join(", ")}).`);
    p.depends = p.depends.filter((d) => ids.has(d) && d !== p.id);
  }
  // ordem de construção (quem é usado vem antes); ciclo = erro
  const order = [];
  const left = [...bp.pieces];
  while (left.length) {
    const i = left.findIndex((p) => p.depends.every((d) => order.some((o) => o.id === d)));
    if (i < 0) {
      errors.push(`Dependência em círculo entre: ${left.map((p) => p.id).join(", ")}.`);
      for (const p of left) p.depends = p.depends.filter((d) => order.some((o) => o.id === d));
      order.push(...left.splice(0));
      break;
    }
    order.push(...left.splice(i, 1));
  }
  const app = order.find((p) => p.id === "app");
  if (!app) errors.push('Falta a peça final "app" com src/App.tsx.');
  else {
    if (!app.files.includes("src/App.tsx")) errors.push('A peça "app" tem que conter src/App.tsx.');
    order.splice(order.indexOf(app), 1);
    order.push(app); // sempre a última
  }
  if (owner.has("src/App.tsx") && owner.get("src/App.tsx") !== "app") errors.push("src/App.tsx só pode estar na peça app.");
  if (order.length < 2) errors.push("Divida em pelo menos 2 peças (lógica separada da interface).");
  if (!order.some((p) => p.test === "unit")) errors.push("Pelo menos uma peça de lógica com test \"unit\" (funções puras testadas).");
  bp.pieces = order;

  for (const [i, a0] of (Array.isArray(raw.acceptance) ? raw.acceptance : []).slice(0, 6).entries()) {
    const w = `acceptance[${i}]`;
    const steps = [];
    for (const [j, s0] of (Array.isArray(a0?.steps) ? a0.steps : []).slice(0, 20).entries()) {
      const d = s0?.do;
      if (!STEP_DO.includes(d)) {
        errors.push(`${w}.steps[${j}]: "do" inválido (use ${STEP_DO.join(", ")}).`);
        continue;
      }
      const s = { do: d };
      if (d === "click") {
        if (str(s0.text, 80)) s.text = str(s0.text, 80);
        else if (str(s0.label, 80)) s.label = str(s0.label, 80);
        else {
          errors.push(`${w}.steps[${j}]: click precisa de "text" ou "label".`);
          continue;
        }
      } else if (d === "fill") {
        if (!str(s0.label, 80)) {
          errors.push(`${w}.steps[${j}]: fill precisa de "label".`);
          continue;
        }
        s.label = str(s0.label, 80);
        s.value = String(s0.value ?? "").slice(0, 200);
      } else if (d === "press") {
        if (!/^[A-Za-z0-9+]{1,24}$/.test(String(s0.key ?? ""))) {
          errors.push(`${w}.steps[${j}]: press precisa de "key" (ex.: Enter, ArrowUp, Space).`);
          continue;
        }
        s.key = s0.key === "Space" ? " " : String(s0.key);
      } else if (d === "expect" || d === "expectNot") {
        if (!str(s0.text, 120)) {
          errors.push(`${w}.steps[${j}]: ${d} precisa de "text".`);
          continue;
        }
        s.text = str(s0.text, 120);
      } else s.ms = Math.max(50, Math.min(2000, Number(s0.ms) || 300));
      steps.push(s);
    }
    if (!steps.some((s) => s.do === "expect" || s.do === "expectNot")) {
      errors.push(`${w}: o roteiro precisa terminar provando algo (expect).`);
      continue;
    }
    bp.acceptance.push({ name: str(a0?.name, 80) || `Roteiro ${i + 1}`, steps });
  }
  if (!bp.acceptance.length) errors.push("Escreva pelo menos 1 roteiro de uso (acceptance).");
  return { bp, errors: [...new Set(errors)].slice(0, 25) };
}

/** Pede o desenho (IA forte) e confere; até 3 tentativas. deps: { askText(system, user), event, log } */
export async function makeBlueprint({ brief, plan, library, learned = [], issues }, deps) {
  const system = [
    blueprintGuide(),
    learned.length ? `\nPEÇAS QUE A NEXUS JÁ APRENDEU E PASSARAM NOS TESTES (reaproveite a ideia quando servir):\n${learned.map((c) => `- ${c.name}: ${c.doc}`).join("\n")}` : "",
    library ? `\nO QUE A BIBLIOTECA DA NEXUS SABE SOBRE ISSO:\n${String(library).slice(0, 4000)}` : "",
  ].join("\n");
  const base = [`Pedido do cliente:\n${brief}`, plan ? `Plano aprovado:\n${typeof plan === "string" ? plan : JSON.stringify(plan)}` : "", issues?.length ? `Problemas da versão anterior:\n- ${issues.join("\n- ")}` : "", "Devolva o JSON completo do desenho."].filter(Boolean).join("\n\n");
  let best = null;
  let user = base;
  for (let round = 1; round <= 3; round++) {
    const raw = parseJson(await deps.askText(system, user));
    const v = raw ? validateBlueprint(raw) : { bp: null, errors: ["Não veio um JSON válido."] };
    deps.log?.(`desenho (tentativa ${round}): ${v.errors.length} problema(s)`);
    if (v.bp?.pieces.length && (!best || v.errors.length < best.errors.length)) best = v;
    if (v.bp && !v.errors.length) break;
    deps.event?.("fix", `A Nexus recusou o desenho do projeto (${v.errors.length} problema(s)) e pediu para refazer`, { code: v.errors.join("\n").slice(0, 1500), path: "desenho" });
    user = `${base}\n\nSua resposta anterior foi recusada pela conferência da Nexus. Corrija TODOS estes pontos e devolva o JSON completo:\n- ${v.errors.join("\n- ")}`;
  }
  if (!best?.bp || best.errors.some((e) => /Falta a peça final|círculo|src\/App\.tsx/.test(e))) throw new Error("O modelo não conseguiu desenhar o projeto em peças válidas.");
  return best;
}

/** O que a IA recebe para escrever UMA peça: o contrato dela, o código das peças de que depende e o mapa do resto. */
export function pieceGuide(bp, piece, dir, similar = []) {
  const read = (f) => {
    try {
      return fs.readFileSync(path.join(dir, f), "utf8");
    } catch {
      return null;
    }
  };
  const deps = bp.pieces.filter((p) => piece.depends.includes(p.id) || (piece.id === "app" && p.id !== "app"));
  const depCode = deps
    .flatMap((p) => p.files.filter((f) => !/\.test\.tsx?$/.test(f)).map((f) => [f, read(f)]))
    .filter(([, c]) => c)
    .map(([f, c]) => `=== ${f} ===\n${c.slice(0, 7000)}`)
    .join("\n\n");
  return [
    `Projeto: ${bp.name} (${bp.kind}). ${bp.summary}`,
    `Visual: modo ${bp.theme.mode}, cor ${bp.theme.accent}, fonte ${bp.theme.font}. Tokens CSS prontos em src/styles.css: --bg, --surface, --surface-2, --line, --text, --muted, --accent, --on-accent, --radius, --font. ${bp.storage === "navegador" ? "Pode guardar no localStorage (sempre com try/catch)." : "Não guarde nada no navegador."}`,
    "",
    "Mapa do projeto (ordem de construção):",
    ...bp.pieces.map((p) => `- ${p.id}${p.id === piece.id ? "  ← ESTA" : ""}: ${p.title} [${p.files.join(", ")}] — ${p.does}`),
    "",
    `ESCREVA AGORA SÓ A PEÇA "${piece.id}" (${piece.title}).`,
    `Contrato: ${piece.does}`,
    `Arquivos (todos, completos): ${piece.files.join(", ")}.`,
    piece.test === "unit" ? "Lógica pura em TypeScript, sem React. O arquivo .test.ts usa vitest (import { describe, it, expect } from \"vitest\") e testa os casos importantes e as bordas." : "Interface em React + TypeScript. Funciona com toque (celular) e teclado; rótulos e aria-label; nada estoura para o lado em 390px.",
    piece.id === "app" ? `src/App.tsx exporta default o componente que monta tudo. Os roteiros de uso que vão ser testados no navegador:\n${bp.acceptance.map((a) => `- ${a.name}: ${a.steps.map((s) => JSON.stringify(s)).join(" → ")}`).join("\n")}\nOs textos e rótulos dos roteiros TÊM de existir na tela exatamente assim.` : "",
    depCode ? `\nCódigo das peças que esta usa (já testadas; importe delas, não reescreva):\n${depCode}` : "",
    similar.length ? `\nPeças parecidas que a Nexus já aprendeu (passaram nos testes; parta delas e adapte):\n${similar.map((c) => `--- ${c.name}: ${c.doc}\n${String(c.code).slice(0, 5000)}`).join("\n\n")}` : "",
    "",
    "Sem biblioteca nova (só react e react-dom). Sem alert/confirm/prompt. Sem dado inventado. Nada de any para esconder erro.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Fonte e tema do desenho no projeto. */
export function writeFreeBase(dir, bp) {
  const css = path.join(dir, "src", "styles.css");
  if (fs.existsSync(css)) {
    let s = fs.readFileSync(css, "utf8").replace(/--accent: #[0-9a-fA-F]{6};/, `--accent: ${bp.theme.accent};`);
    if (bp.theme.mode === "light")
      s = s
        .replace("--bg: #0b0c10;", "--bg: #f6f7fb;")
        .replace("--surface: #14161d;", "--surface: #ffffff;")
        .replace("--surface-2: #1a1d26;", "--surface-2: #f1f3f8;")
        .replace("--line: #252a36;", "--line: #e3e6ee;")
        .replace("--text: #eef0f6;", "--text: #11131a;")
        .replace("--muted: #8f96a8;", "--muted: #5f6678;")
        .replace("color-scheme: dark;", "color-scheme: light;");
    s = s.replace(/--font: "[^"]+"/, `--font: "${bp.theme.font}"`);
    fs.writeFileSync(css, s);
  }
  const idx = path.join(dir, "index.html");
  if (fs.existsSync(idx)) {
    const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(bp.theme.font).replace(/%20/g, "+")}:wght@400;500;600;700&display=swap`;
    const block = `<!-- nexus:fonts -->\n    <link rel="preconnect" href="https://fonts.googleapis.com" />\n    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n    <link rel="stylesheet" href="${href}" />\n    <!-- /nexus:fonts -->`;
    let html = fs.readFileSync(idx, "utf8").replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(bp.name)}</title>`);
    html = html.replace(/<!-- nexus:fonts -->[\s\S]*?<!-- \/nexus:fonts -->/, block);
    fs.writeFileSync(idx, html);
  }
  fs.writeFileSync(path.join(dir, "nexus-desenho.json"), `${JSON.stringify(bp, null, 2)}\n`);
}

export const usesFreeEngine = (dir) => fs.existsSync(path.join(dir, "src", "main.tsx")) && !fs.existsSync(path.join(dir, "src", "kit")) && !fs.existsSync(path.join(dir, "src", "app", "app.json"));

/** Peça que passou vira peça aprendida (todos os arquivos dela num bloco). */
export function pieceComponent(bp, piece, dir) {
  const parts = piece.files
    .map((f) => {
      try {
        return `// === ${f} ===\n${fs.readFileSync(path.join(dir, f), "utf8")}`;
      } catch {
        return "";
      }
    })
    .filter(Boolean);
  return { target: "livre", name: `${pascal(piece.id)}${pascal(bp.kind)}`.slice(0, 40), doc: `${piece.title} (${bp.kind} "${bp.name}"): ${piece.does}`.slice(0, 600), code: parts.join("\n\n"), example: { files: piece.files } };
}

/** Peças aprendidas parecidas com um texto (por palavras em comum). */
export function similarLearned(learned, text, n = 2) {
  const words = (t) => new Set(String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z]{4,}/g) ?? []);
  const want = words(text);
  return learned
    .map((c) => ({ c, score: [...words(c.doc)].filter((w) => want.has(w)).length }))
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map((x) => x.c);
}
