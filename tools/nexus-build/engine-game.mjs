// V59.6 — Motor de JOGO 3D de mundo aberto. A IA não escreve código: o Analista de jogo estuda a mecânica do jogo
// de referência (o que é público: gênero, combate, equipe, mundo, veículos, missões) e escreve o documento de mecânicas;
// depois a IA DESCREVE o jogo novo (mundo, equipe, inimigos, missões, história) em JSON e a Nexus confere e monta.
// Referência é para aprender o mecanismo: nome, história, personagens e visual saem NOVOS.
import fs from "node:fs";
import path from "node:path";
import { parseJson } from "./engine.mjs";

export const wantsGame3D = (text) =>
  /\b(jogo|game|rpg|gacha)\b/i.test(String(text)) && /(3d|mundo aberto|open[- ]world|terceira pessoa|personage(m|ns)|anime|cidade aberta|explorar)/i.test(String(text));

const HEX = /^#[0-9a-f]{6}$/i;
const str = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Number(v))) : d);
const col = (v, d) => (HEX.test(String(v ?? "")) ? String(v).toLowerCase() : d);
const WEAPONS = ["lamina", "martelo", "cajado"];
const QUESTS = ["talk", "defeat", "collect", "reach"];

export const MECHANICS_SYSTEM = [
  "Você é o ANALISTA DE JOGO da Nexus. Estude a MECÂNICA do jogo de referência (só o que é público: gênero, combate, equipe, mundo, deslocamento, veículos, missões, progressão, ritmo) e escreva o documento de mecânicas que a equipe vai usar para criar um jogo NOVO.",
  "Não copie nome, história, personagens, falas nem arte da referência: aprenda COMO funciona e descreva o mecanismo.",
  "O motor da Nexus já tem: terceira pessoa com câmera orbital, correr, pular, esquiva com invencibilidade curta, equipe de até 4 com troca na hora, combo de 3 golpes, habilidade com recarga, ultimate que carrega acertando, inimigos com IA (vagar, perseguir, atacar), cidade aberta em quarteirões, carro dirigível, NPCs com diálogo, missões de falar/derrotar/coletar/chegar, nível, moedas, progresso salvo, minimapa, controles de celular.",
  "Responda em tópicos curtos: 1) loop principal (o que o jogador faz a cada 30 s, 5 min, 1 h); 2) combate (ritmo, combo, papel de cada função na equipe, números sugeridos de dano/recarga); 3) mundo (clima, hora do dia, densidade, pontos de interesse); 4) missões (tipos e ordem para ensinar o jogo); 5) progressão; 6) o que a referência tem que o motor ainda não tem (para a Nexus aprender depois).",
].join("\n");

export function gameGuide() {
  return [
    "Você NÃO escreve código. Você DESCREVE o jogo em JSON; a Nexus monta com as mecânicas testadas.",
    "Crie um mundo, uma história e personagens ORIGINAIS (a referência ensina a mecânica, não é para copiar nome, personagem ou história).",
    "Responda SÓ com o JSON neste formato:",
    `{"title":"","tagline":"","world":{"seed":7,"district":"","timeOfDay":"day|dusk|night","palette":{"sky":"#hex","horizon":"#hex","fog":"#hex","ground":"#hex","road":"#hex","sidewalk":"#hex","buildings":["#hex","#hex","#hex","#hex"],"accent":"#hex","window":"#hex"}},"party":[{"name":"","role":"","color":"#hex","hair":"#hex","skin":"#hex","weapon":"lamina|martelo|cajado","attack":12,"speed":7,"hp":120,"skill":{"name":"","damage":38,"radius":4.5,"cooldown":5},"ultimate":{"name":"","damage":110,"radius":9},"model":"assets/x.vrm (só se o dono mandou)"}],"enemies":[{"name":"","color":"#hex","hp":60,"damage":7,"speed":3.4,"count":6}],"vehicles":[{"name":"","color":"#hex","speed":30}],"npcs":[{"id":"","name":"","color":"#hex","dialog":["fala 1","fala 2"]}],"quests":[{"id":"q1","title":"","text":"","type":"talk|defeat|collect|reach","target":"id do npc | nome do inimigo | fragmento | mirante","count":1,"reward":{"xp":30,"coins":10}}],"story":{"intro":["",""]}}`,
    "Equipe: 2 a 4 personagens com funções diferentes (ex.: ataque rápido, defesa/dano em área, longe/suporte). Números: attack 8-20, speed 5-8, hp 80-200, skill.damage 25-60, cooldown 3-9, ultimate.damage 80-160.",
    "Inimigos: 1 a 4 tipos, do tema do mundo. Missões: 3 a 8, começando por talk (apresenta a história), depois ensinando combate (defeat), exploração (collect) e o carro (reach). target de defeat = nome exato de um inimigo; de talk = id de um npc; de collect = fragmento; de reach = mirante.",
    "Paleta: cores que combinam com o clima do mundo; buildings claros o bastante para as janelas aparecerem.",
  ].join("\n");
}

export function validateGame(raw) {
  const errors = [];
  if (!raw || typeof raw !== "object") return { spec: null, errors: ["A resposta não é um JSON de objeto."] };
  const w0 = raw.world ?? {}, p0 = w0.palette ?? {};
  const spec = {
    title: str(raw.title, 50) || "Jogo",
    tagline: str(raw.tagline, 180),
    world: {
      seed: Math.round(num(w0.seed, 1, 99999, 7)),
      district: str(w0.district, 40) || "Distrito",
      timeOfDay: ["day", "dusk", "night"].includes(w0.timeOfDay) ? w0.timeOfDay : "dusk",
      palette: {
        sky: col(p0.sky, "#6f7dff"), horizon: col(p0.horizon, "#ffb3c7"), fog: col(p0.fog, "#c7b8ff"), ground: col(p0.ground, "#2c3040"), road: col(p0.road, "#22252f"), sidewalk: col(p0.sidewalk, "#4a4f63"),
        buildings: (Array.isArray(p0.buildings) ? p0.buildings : []).map((c) => col(c, null)).filter(Boolean).slice(0, 6),
        accent: col(p0.accent, "#ff5fa2"), window: col(p0.window, "#ffe6a3"),
      },
    },
    party: [], enemies: [], vehicles: [], npcs: [], quests: [],
    story: { intro: (Array.isArray(raw.story?.intro) ? raw.story.intro : []).map((l) => str(l, 140)).filter(Boolean).slice(0, 4) },
  };
  if (spec.world.palette.buildings.length < 2) { spec.world.palette.buildings = ["#e9dcff", "#ffd9e6", "#d2e9ff", "#fff0c4"]; errors.push("world.palette.buildings precisa de 2 a 6 cores (#hex)."); }
  for (const [i, c] of (Array.isArray(raw.party) ? raw.party : []).slice(0, 4).entries()) {
    const name = str(c?.name, 24);
    if (!name) { errors.push(`party[${i}]: falta name.`); continue; }
    const m = {
      name, role: str(c.role, 24) || "Aventureiro", color: col(c.color, "#ff5fa2"), hair: col(c.hair, "#2b1b3d"), skin: col(c.skin, "#ffd9c4"),
      weapon: WEAPONS.includes(c.weapon) ? c.weapon : "lamina",
      attack: num(c.attack, 5, 30, 12), speed: num(c.speed, 4, 9, 7), hp: Math.round(num(c.hp, 60, 260, 120)),
      skill: { name: str(c.skill?.name, 30) || "Habilidade", damage: num(c.skill?.damage, 10, 90, 38), radius: num(c.skill?.radius, 2, 9, 4.5), cooldown: num(c.skill?.cooldown, 2, 15, 5) },
      ultimate: { name: str(c.ultimate?.name, 30) || "Ultimate", damage: num(c.ultimate?.damage, 40, 250, 110), radius: num(c.ultimate?.radius, 4, 14, 9) },
    };
    if (/^assets\/[\w\-./]+\.(vrm|glb)$/i.test(String(c.model ?? ""))) m.model = c.model;
    spec.party.push(m);
  }
  if (spec.party.length < 2) errors.push("party: 2 a 4 personagens.");
  for (const [i, e] of (Array.isArray(raw.enemies) ? raw.enemies : []).slice(0, 4).entries()) {
    const name = str(e?.name, 30);
    if (!name) { errors.push(`enemies[${i}]: falta name.`); continue; }
    spec.enemies.push({ name, color: col(e.color, "#7fe3ff"), hp: Math.round(num(e.hp, 20, 400, 60)), damage: num(e.damage, 2, 30, 7), speed: num(e.speed, 1.5, 6, 3.2), count: Math.round(num(e.count, 1, 10, 5)) });
  }
  if (!spec.enemies.length) errors.push("enemies: pelo menos 1 tipo.");
  const v0 = Array.isArray(raw.vehicles) ? raw.vehicles[0] : null;
  spec.vehicles = [{ name: str(v0?.name, 30) || "Carro", color: col(v0?.color, spec.world.palette.accent), speed: num(v0?.speed, 15, 45, 30) }];
  const ids = new Set();
  for (const [i, n] of (Array.isArray(raw.npcs) ? raw.npcs : []).slice(0, 6).entries()) {
    const id = str(n?.id, 20).toLowerCase().replace(/[^a-z0-9_-]/g, "") || `npc${i + 1}`;
    const dialog = (Array.isArray(n?.dialog) ? n.dialog : []).map((l) => str(l, 160)).filter(Boolean).slice(0, 6);
    if (!str(n?.name, 24) || !dialog.length) { errors.push(`npcs[${i}]: precisa de name e dialog.`); continue; }
    ids.add(id);
    spec.npcs.push({ id, name: str(n.name, 24), color: col(n.color, "#ffd166"), dialog });
  }
  const enemyNames = new Set(spec.enemies.map((e) => e.name));
  for (const [i, q] of (Array.isArray(raw.quests) ? raw.quests : []).slice(0, 8).entries()) {
    const type = QUESTS.includes(q?.type) ? q.type : null;
    if (!type || !str(q.title, 60)) { errors.push(`quests[${i}]: precisa de title e type (${QUESTS.join(", ")}).`); continue; }
    let target = str(q.target, 30);
    if (type === "talk" && !ids.has(target)) { errors.push(`quests[${i}]: target "${target}" não é id de npc.`); target = [...ids][0] ?? ""; if (!target) continue; }
    if (type === "defeat" && !enemyNames.has(target)) { errors.push(`quests[${i}]: target "${target}" não é nome de inimigo.`); target = spec.enemies[0]?.name ?? ""; }
    if (type === "collect") target = "fragmento";
    if (type === "reach") target = "mirante";
    spec.quests.push({ id: `q${spec.quests.length + 1}`, title: str(q.title, 60), text: str(q.text, 140), type, target, count: type === "talk" || type === "reach" ? 1 : Math.round(num(q.count, 1, 12, 4)), reward: { xp: Math.round(num(q.reward?.xp, 0, 1000, 60)), coins: Math.round(num(q.reward?.coins, 0, 1000, 20)) } });
  }
  if (spec.quests.length < 2) errors.push("quests: 3 a 8 missões.");
  return { spec, errors };
}

/** pede a descrição do jogo (até 3 tentativas), como o motor de sistemas */
export async function makeGame({ brief, plan, mechanics, current, changes, issues }, deps) {
  const base = [
    `Pedido do cliente:\n${brief}`,
    plan ? `Plano aprovado:\n${plan}` : "",
    mechanics ? `DOCUMENTO DE MECÂNICAS (do Analista de jogo):\n${mechanics}` : "",
    current ? `Jogo atual (JSON):\n${JSON.stringify(current)}` : "",
    changes ? `O cliente pediu estas mudanças (aplique TODAS e mantenha o resto):\n${changes}` : "",
    issues?.length ? `A conferência (que jogou sozinha) achou:\n- ${issues.join("\n- ")}` : "",
    "Devolva o JSON completo do jogo.",
  ].filter(Boolean).join("\n\n");
  let best = null, user = base;
  for (let round = 1; round <= 3; round++) {
    const raw = parseJson(await deps.askText(gameGuide(), user));
    const v = raw ? validateGame(raw) : { spec: null, errors: ["Não veio um JSON válido."] };
    if (v.spec && v.spec.party.length >= 2 && (!best || v.errors.length < best.errors.length)) best = v;
    if (v.spec && !v.errors.length) break;
    deps.event?.("fix", `A Nexus recusou a descrição do jogo (${v.errors.length} problema(s)) e pediu para refazer`, { code: v.errors.join("\n").slice(0, 1500), path: "jogo" });
    user = `${base}\n\nSua resposta anterior foi recusada. Corrija TODOS estes pontos e devolva o JSON completo:\n- ${v.errors.join("\n- ")}`;
  }
  if (!best?.spec) throw new Error("O modelo não conseguiu descrever o jogo.");
  return best;
}

export const usesGameEngine = (dir) => fs.existsSync(path.join(dir, "src", "game", "game.json")) && fs.existsSync(path.join(dir, "src", "engine", "game.js"));
export const readGame = (dir) => { try { return JSON.parse(fs.readFileSync(path.join(dir, "src", "game", "game.json"), "utf8")); } catch { return null; } };
export function writeGame(dir, spec) {
  fs.writeFileSync(path.join(dir, "src", "game", "game.json"), `${JSON.stringify(spec, null, 2)}\n`);
  const idx = path.join(dir, "index.html");
  if (fs.existsSync(idx)) fs.writeFileSync(idx, fs.readFileSync(idx, "utf8").replace(/<title>[\s\S]*?<\/title>/, `<title>${spec.title.replace(/</g, "&lt;")}</title>`));
}

/** roda DENTRO da página do jogo: a Nexus joga sozinha e confere cada mecânica */
export async function playtest(page) {
  const out = [];
  const S = () => page.evaluate(() => window.__game.state());
  const wait = (ms) => page.waitForTimeout(ms);
  if (!(await page.evaluate(() => Boolean(window.__game)).catch(() => false))) return ["O jogo não abriu (sem o motor na página)."];
  await page.evaluate(() => window.__game.start());
  await wait(600);
  const f0 = await page.evaluate(() => window.__game.frames());
  await wait(1500);
  if ((await page.evaluate(() => window.__game.frames())) - f0 < 3) out.push("A tela do jogo travou (não desenha quadros).");
  const a = await S();
  await page.keyboard.down("KeyW"); await wait(1000); await page.keyboard.up("KeyW");
  const b = await S();
  if (Math.hypot(b.pos[0] - a.pos[0], b.pos[2] - a.pos[2]) < 0.5) out.push("Andar não funciona (W não move o personagem).");
  if (b.party.length > 1) { await page.keyboard.press("Digit2"); await wait(250); if ((await S()).active !== 1) out.push("Trocar de personagem (tecla 2) não funciona."); }
  const hp0 = await page.evaluate(() => window.__game.enemyAhead());
  for (let i = 0; i < 3; i++) { await page.keyboard.press("KeyJ"); await wait(360); }
  const c = await S();
  if (!((c.enemyHp[0] ?? 0) < hp0)) out.push("O golpe não acerta o inimigo na frente.");
  if (!(c.ult > 0)) out.push("A ultimate não carrega ao acertar.");
  await page.evaluate(() => window.__game.toNpc()); await wait(150);
  const q0 = (await S()).quest;
  await page.keyboard.press("KeyE"); await wait(150);
  if (!(await S()).dialog && q0) out.push("Falar com o NPC (E) não abre o diálogo.");
  for (let i = 0; i < 8 && (await S()).dialog; i++) { await page.keyboard.press("KeyE"); await wait(100); }
  await page.evaluate(() => window.__game.toCar()); await wait(150);
  await page.keyboard.press("KeyE"); await wait(150);
  const d0 = await S();
  if (!d0.driving) out.push("Entrar no carro (E perto dele) não funciona.");
  else { await page.keyboard.down("KeyW"); await wait(1200); await page.keyboard.up("KeyW"); const d1 = await S(); if (Math.hypot(d1.pos[0] - d0.pos[0], d1.pos[2] - d0.pos[2]) < 0.5) out.push("O carro não anda."); await page.keyboard.press("KeyE"); }
  if ((await S()).chunks < 9) out.push("A cidade não carregou os quarteirões em volta.");
  return out;
}
