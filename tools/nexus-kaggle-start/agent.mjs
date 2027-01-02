// Robô que liga os notebooks do Kaggle clicando "Run All", usando os COOKIES salvos do usuário
// (login já feito), sem passar por tela de login nem captcha. Roda no GitHub Actions.
// Pega as contas + cookies da Nexus via callback (autenticado pelo token do job).
// Vars: JOB_ID, JOB_TOKEN, NEXUS_URL (opcional).
import { chromium } from "playwright";

const NEXUS = (process.env.NEXUS_URL || "https://intelligent-ai-router.lovable.app").replace(/\/$/, "");
const TOKEN = process.env.JOB_TOKEN || "";
const JOB = process.env.JOB_ID || "";

async function api(method, body) {
  const r = await fetch(`${NEXUS}/api/public/film/job?id=${encodeURIComponent(JOB)}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "User-Agent": "nexus-kaggle-start/1.0",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Nexus ${method} ${r.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}
const stage = (s, extra = {}) => api("POST", { stage: s, ...extra }).catch((e) => console.error(e.message));

// Normaliza um cookie (formato Cookie-Editor / DevTools) pro formato do Playwright.
function normCookie(c) {
  const out = { name: c.name, value: String(c.value ?? "") };
  let domain = c.domain || ".kaggle.com";
  out.domain = domain;
  out.path = c.path || "/";
  if (typeof c.expirationDate === "number") out.expires = Math.floor(c.expirationDate);
  else if (typeof c.expires === "number" && c.expires > 0) out.expires = Math.floor(c.expires);
  out.httpOnly = Boolean(c.httpOnly);
  out.secure = c.secure !== false;
  const ss = String(c.sameSite || "").toLowerCase();
  out.sameSite = ss === "strict" ? "Strict" : ss === "none" || ss === "no_restriction" ? "None" : "Lax";
  return out;
}

async function startOne(browser, acc) {
  const label = acc.user || acc.slug || "conta";
  if (!Array.isArray(acc.cookies) || !acc.cookies.length) {
    console.error(`${label}: sem cookies salvos — pulando`);
    return { slug: acc.slug, user: acc.user, ok: false, reason: "sem_cookies" };
  }
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent:
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  });
  try {
    await ctx.addCookies(acc.cookies.map(normCookie).filter((c) => c.name && c.domain));
    const page = await ctx.newPage();
    await page.goto(acc.editUrl, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await page.waitForTimeout(6000);
    const url = page.url();
    if (/\/account\/login|\/account\/login\?|accounts\.|signin|\/login/i.test(url)) {
      return { slug: acc.slug, user: acc.user, ok: false, reason: "login_expirado" };
    }
    // Acha e clica o "Run All" (tenta várias formas; o editor é pesado, então espera).
    let clicked = false;
    for (let t = 0; t < 12 && !clicked; t++) {
      for (const loc of [
        page.getByRole("button", { name: /run all/i }),
        page.locator('button:has-text("Run All")'),
        page.locator('[aria-label="Run All"]'),
      ]) {
        if (await loc.count().catch(() => 0)) {
          await loc.first().click({ timeout: 5000 }).then(() => (clicked = true)).catch(() => {});
          if (clicked) break;
        }
      }
      if (!clicked) await page.waitForTimeout(5000);
    }
    if (!clicked) return { slug: acc.slug, user: acc.user, ok: false, reason: "botao_run_all_nao_achado" };
    // Confirma que a sessão começou.
    await page.waitForTimeout(8000);
    const body = (await page.locator("body").innerText().catch(() => "")) || "";
    const starting = /session is starting|queued|running|starting/i.test(body);
    return { slug: acc.slug, user: acc.user, ok: true, starting };
  } catch (e) {
    return { slug: acc.slug, user: acc.user, ok: false, reason: String(e.message || e).slice(0, 200) };
  } finally {
    await ctx.close().catch(() => {}); // fechar o contexto não para a sessão (ela roda no servidor do Kaggle)
  }
}

async function main() {
  if (!TOKEN || !JOB) throw new Error("faltam JOB_TOKEN ou JOB_ID");
  const spec = await api("GET");
  const accounts = Array.isArray(spec.accounts) ? spec.accounts : [];
  if (!accounts.length) throw new Error("nenhuma conta configurada (faltam os secrets de cookies)");

  await stage("ligando", { total: accounts.length });
  const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const results = [];
  try {
    for (const acc of accounts) {
      await stage("ligando conta", { conta: acc.user || acc.slug });
      results.push(await startOne(browser, acc));
    }
  } finally {
    await browser.close().catch(() => {});
  }
  const okCount = results.filter((r) => r.ok).length;
  await api("POST", { op: "kaggle_done", results, ok: okCount });
  console.log(JSON.stringify(results, null, 2));
  if (!okCount) throw new Error("nenhuma conta ligou (veja os motivos acima)");
}

main().catch(async (e) => {
  console.error(e);
  await api("POST", { stage: "falhou", error: String(e.message || e).slice(0, 500) }).catch(() => {});
  process.exit(1);
});
