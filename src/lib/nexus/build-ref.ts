// Referências de projeto: a Nexus estuda COMO foi feito (técnica), não copia. Partes puras (navegador,
// servidor e runner usam a mesma conta para a trava contra cópia).

/** Linha "significativa" de código: sem espaços extras, sem import, com pelo menos 25 caracteres. */
export function normLine(line: string) {
  const l = line.trim().replace(/\s+/g, " ");
  if (l.length < 25 || /^(import |export \* from|\/\/|\/\*|\*|<!--|"use )/.test(l)) return null;
  return l;
}

/** FNV-1a 32 bits em hex (igual ao do runner). */
export function fnv(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

const CODE = /\.(tsx?|jsx?|vue|svelte|css|scss|html|astro)$/i;
const SKIP = /(^|\/)(node_modules|dist|build|\.next|vendor|public)\//;

/** Impressão digital do código: hashes das linhas significativas (até 6000). */
export function fingerprint(files: { path: string; content: string }[], max = 6000) {
  const out = new Set<string>();
  for (const f of files) {
    if (!CODE.test(f.path) || SKIP.test(f.path)) continue;
    for (const line of f.content.split("\n")) {
      const n = normLine(line);
      if (n) out.add(fnv(n));
      if (out.size >= max) return [...out];
    }
  }
  return [...out];
}

/** Arquivos que mostram a técnica: estilos, componentes visuais, animação, layout, configuração. */
export function pickStudyFiles(files: { path: string; content: string }[], budget = 55_000) {
  const score = (p: string, c: string) => {
    let s = 0;
    if (/\.(css|scss)$|tailwind\.config|theme|tokens/i.test(p)) s += 6;
    if (/gsap|ScrollTrigger|three|@react-three|framer-motion|IntersectionObserver|requestAnimationFrame|lenis|locomotive/i.test(c)) s += 8;
    if (/(App|main|layout|index|page)\.(tsx?|jsx?|vue|svelte|html)$/i.test(p)) s += 5;
    if (/components?\//i.test(p)) s += 3;
    if (/package\.json$/.test(p)) s += 4;
    if (/\.test\.|\.spec\.|__tests__|\.d\.ts$|lock/i.test(p)) s -= 20;
    return s;
  };
  const cand = files
    .filter((f) => (CODE.test(f.path) || /package\.json$/.test(f.path)) && !SKIP.test(f.path) && f.content.length < 40_000)
    .map((f) => ({ f, s: score(f.path, f.content) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);
  const out: { path: string; content: string }[] = [];
  let used = 0;
  for (const { f } of cand) {
    if (used + f.content.length > budget) continue;
    out.push(f);
    used += f.content.length;
    if (out.length >= 14) break;
  }
  return out;
}

export const STUDY_SYSTEM = `Você é diretor técnico e de arte estudando um projeto web pronto para ENSINAR uma equipe a fazer trabalhos próprios com a mesma qualidade.
Escreva em português um "estudo de técnica" em Markdown, com estas seções:
1. Visão geral: que tipo de projeto é e o que o torna bom.
2. Arquitetura e organização: pastas, componentes, como os dados fluem.
3. Sistema visual: como organiza cores, tipografia, espaçamento (tokens), ritmo das seções.
4. Movimento e interação: quais técnicas de animação usa (bibliotecas, gatilhos de rolagem, transições), como respeita "reduzir movimento" e desempenho.
5. Responsivo, acessibilidade e desempenho: como resolve.
6. Como aplicar de forma PRÓPRIA: para cada técnica, o princípio por trás e 2 formas diferentes de usar em outro projeto.
7. O que evitar e como superar este projeto.
Regras: ensine o princípio, não o conteúdo. NÃO copie textos, nomes, marcas, imagens nem trechos de código maiores que 3 linhas (só para ilustrar uma técnica). No máximo 900 palavras.`;
