"""Varredura profunda de segurança pedida pela Nexus (roda numa máquina do GitHub).

O que faz, com o projeto que o dono enviou:
  1. gitleaks   -> chaves e senhas no código
  2. semgrep    -> falhas de código conhecidas (injeção, XSS, SSRF, criptografia fraca...)
  3. osv-scanner-> bibliotecas com vulnerabilidade
  4. trivy      -> configuração perigosa (Dockerfile, infraestrutura)
  5. Postgres   -> aplica as migrações num banco de teste e confere tabela por tabela o RLS real
  6. Site       -> se o dono informou o endereço publicado: testa as rotas SEM login (sem gravar nada),
                   cabeçalhos de segurança, arquivos expostos (.env, .git), CORS e cookies
  7. Strix      -> se pedido: IA atacando o site de verdade (usa a própria Nexus como IA)

Nada é gravado no site testado: só GET/HEAD/OPTIONS e, nas rotas que gravam, um corpo inválido
(o servidor tem que recusar antes de gravar). O código do cliente é apagado no fim.
"""
import json, os, re, shutil, subprocess, sys, tempfile, time, zipfile, urllib.request, urllib.error
from pathlib import Path
from urllib.parse import urljoin

BASE = os.environ.get("NEXUS_URL", "https://intelligent-ai-router.lovable.app").rstrip("/")
JOB_ID = os.environ["JOB_ID"]
TOKEN = os.environ["JOB_TOKEN"]
API = f"{BASE}/api/public/film/job?id={JOB_ID}"
UA = "Mozilla/5.0 (X11; Linux x86_64) nexus-security/1.0"
AUTH = {"Authorization": f"Bearer {TOKEN}", "User-Agent": UA}
WORK = Path(tempfile.mkdtemp(prefix="nexus-sec-"))
SRC = WORK / "src"
findings: list[dict] = []
tools: dict[str, str] = {}


def call(url, method="GET", data=None, headers=None, timeout=60):
    req = urllib.request.Request(url, data=data, method=method, headers={**AUTH, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


CUR = {"stage": "começando"}


def stage(name, log=None):
    CUR["stage"] = name
    try:
        call(API, "POST", json.dumps({"stage": name, **({"log": log} if log else {})}).encode(), {"Content-Type": "application/json"})
    except Exception:
        pass


def note(text):
    """V55: linha ao vivo do que a máquina está fazendo (aparece no Security Lab)."""
    stage(CUR["stage"], str(text)[:300])


ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")


def run_live(cmd, timeout, label, **kw):
    """Roda e vai mandando o que a ferramenta escreve (no máximo 1 linha a cada 12 s, e um sinal de vida por minuto)."""
    t0 = time.time()
    try:
        p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1, **kw)
    except Exception as e:
        return subprocess.CompletedProcess(cmd, 99, "", str(e))
    out, last_sent, pending = [], 0.0, ""
    import selectors
    sel = selectors.DefaultSelector()
    sel.register(p.stdout, selectors.EVENT_READ)
    while True:
        now = time.time()
        if now - t0 > timeout:
            p.kill()
            note(f"{label}: tempo esgotado ({int(timeout // 60)} min)")
            break
        if sel.select(timeout=5):
            line = p.stdout.readline()
            if not line and p.poll() is not None:
                break
            line = ANSI.sub("", line).strip()
            if line:
                out.append(line)
                if len(line) > 8 and not set(line) <= set("─━-=│|+ .·•"):
                    pending = line
        elif p.poll() is not None:
            break
        if pending and now - last_sent >= 12:
            note(f"{label}: {pending}")
            pending, last_sent = "", now
        elif now - last_sent >= 60:
            note(f"{label}: trabalhando há {int((now - t0) // 60)} min")
            last_sent = now
    p.wait()
    return subprocess.CompletedProcess(cmd, p.returncode, "\n".join(out[-4000:]), "")


def add(tool, severity, title, file, line, evidence, fix, rule=None, category="codigo", confirmed=True):
    findings.append({
        "id": "", "severity": severity, "category": category, "title": title[:300],
        "file": str(file)[:400], "line": line if isinstance(line, int) else None,
        "evidence": str(evidence)[:400], "fix": fix[:600], "source": "deep",
        "confirmed": confirmed, "tool": tool, **({"rule": rule} if rule else {}),
    })


def rel(p):
    try:
        return str(Path(p).resolve().relative_to(SRC.resolve()))
    except Exception:
        return str(p)


def run(cmd, timeout=900, **kw):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, **kw)
    except Exception as e:  # ferramenta ausente ou travou
        return subprocess.CompletedProcess(cmd, 99, "", str(e))


# ---------- 0. projeto ----------
def unpack():
    data = call(API + "&asset=zip", timeout=300)
    z = WORK / "p.zip"
    z.write_bytes(data)
    SRC.mkdir()
    with zipfile.ZipFile(z) as zf:
        for m in zf.infolist():
            target = (SRC / m.filename).resolve()
            if not str(target).startswith(str(SRC.resolve())):  # nada de ../
                continue
            if m.is_dir():
                target.mkdir(parents=True, exist_ok=True)
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                with zf.open(m) as s, open(target, "wb") as d:
                    shutil.copyfileobj(s, d)
    z.unlink()
    # ZIP com uma pasta só na raiz: entra nela
    kids = [p for p in SRC.iterdir() if not p.name.startswith("__MACOSX")]
    return kids[0] if len(kids) == 1 and kids[0].is_dir() else SRC


SEV = {"CRITICAL": "critica", "HIGH": "alta", "ERROR": "alta", "MEDIUM": "media", "WARNING": "media",
       "MODERATE": "media", "LOW": "baixa", "INFO": "baixa", "UNKNOWN": "baixa"}


# ---------- 1. gitleaks ----------
def gitleaks(root):
    out = WORK / "gitleaks.json"
    r = run(["gitleaks", "detect", "--no-git", "--source", str(root), "--report-format", "json",
             "--report-path", str(out), "--redact", "--exit-code", "0"])
    if r.returncode == 99 or not out.exists():
        tools["gitleaks"] = "não rodou"
        return
    items = json.loads(out.read_text() or "[]")
    for it in items[:150]:
        f = rel(it.get("File", ""))
        if re.search(r"(^|/)(\.env\.example|\.env\.sample|test|tests|__tests__|fixtures?)(/|$)", f):
            continue
        add("gitleaks", "critica", f"Chave ou senha no código ({it.get('RuleID', 'segredo')})", f,
            it.get("StartLine"), it.get("Match", "")[:120],
            "Troque essa chave AGORA no serviço de origem (ela já vazou) e passe a ler de variável de ambiente.",
            rule=f"gitleaks-{it.get('RuleID')}", category="segredo")
    tools["gitleaks"] = f"{len(items)} achado(s)"


# ---------- 2. semgrep ----------
def semgrep(root):
    out = WORK / "semgrep.json"
    r = run(["semgrep", "scan", "--config", "p/default", "--config", "p/secrets", "--json", "--quiet",
             "--metrics", "off", "--timeout", "20", "-o", str(out), str(root)], timeout=1500)
    if not out.exists():
        tools["semgrep"] = "não rodou"
        return
    res = json.loads(out.read_text() or "{}").get("results", [])
    for it in res[:250]:
        ex = it.get("extra", {})
        meta = ex.get("metadata", {})
        sev = SEV.get(str(meta.get("impact") or ex.get("severity", "")).upper(), "media")
        if str(meta.get("confidence", "")).upper() == "LOW" and sev in ("critica", "alta"):
            sev = "media"
        rid = it.get("check_id", "").split(".")[-1]
        add("semgrep", sev, f"{ex.get('message', rid).splitlines()[0][:200]}", rel(it.get("path")),
            it.get("start", {}).get("line"), (ex.get("lines") or "")[:200],
            ("Veja a regra: " + (meta.get("source") or rid)) if not meta.get("fix") else str(meta.get("fix")),
            rule=f"semgrep-{rid}")
    tools["semgrep"] = f"{len(res)} achado(s)"


# ---------- 3. osv-scanner ----------
def osv(root):
    r = run(["osv-scanner", "scan", "source", "-r", "--format", "json", str(root)], timeout=900)
    if r.returncode == 99 or not r.stdout.strip():
        tools["osv-scanner"] = "não rodou"
        return
    n = 0
    for res in json.loads(r.stdout).get("results", []):
        src = rel(res.get("source", {}).get("path", ""))
        for pkg in res.get("packages", []):
            p = pkg.get("package", {})
            for g in pkg.get("groups", []) or [{"ids": [v.get("id")] for v in pkg.get("vulnerabilities", [])}]:
                sev = "media"
                try:
                    score = float(g.get("max_severity") or 0)
                    sev = "critica" if score >= 9 else "alta" if score >= 7 else "media" if score >= 4 else "baixa"
                except Exception:
                    pass
                ids = ", ".join(g.get("ids", [])[:3])
                add("osv-scanner", sev, f"{p.get('name')}@{p.get('version')}: vulnerabilidade {ids}", src, None,
                    ids, f"Atualize {p.get('name')} para uma versão corrigida (veja {ids} em osv.dev).",
                    rule=f"osv-{p.get('name')}", category="dependencia")
                n += 1
    tools["osv-scanner"] = f"{n} achado(s)"


# ---------- 4. trivy (configuração) ----------
def trivy(root):
    out = WORK / "trivy.json"
    run(["trivy", "fs", "--scanners", "misconfig", "--format", "json", "-o", str(out), "--quiet", str(root)])
    if not out.exists():
        tools["trivy"] = "não rodou"
        return
    n = 0
    for res in json.loads(out.read_text() or "{}").get("Results", []) or []:
        for m in res.get("Misconfigurations", []) or []:
            if m.get("Status") == "PASS":
                continue
            n += 1
            add("trivy", SEV.get(m.get("Severity", ""), "media"), m.get("Title", "Configuração insegura"),
                res.get("Target"), (m.get("CauseMetadata") or {}).get("StartLine"), m.get("Message", ""),
                m.get("Resolution", "Ajuste a configuração."), rule=f"trivy-{m.get('ID')}", category="configuracao")
    tools["trivy"] = f"{n} achado(s)"


# ---------- 5. banco real: RLS ----------
STUBS = """
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname='supabase_admin') then create role supabase_admin nologin; end if;
end $$;
create schema if not exists auth; create schema if not exists storage; create schema if not exists extensions;
create extension if not exists pgcrypto; create extension if not exists "uuid-ossp";
create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb, raw_app_meta_data jsonb, created_at timestamptz default now());
create or replace function auth.uid() returns uuid language sql stable as $f$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $f$;
create or replace function auth.role() returns text language sql stable as $f$ select current_setting('request.jwt.claim.role', true) $f$;
create or replace function auth.jwt() returns jsonb language sql stable as $f$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $f$;
create table if not exists storage.buckets (id text primary key, name text, public boolean default false, created_at timestamptz default now());
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, metadata jsonb, created_at timestamptz default now());
create or replace function storage.foldername(name text) returns text[] language sql immutable as $f$ select string_to_array(name, '/') $f$;
"""


def migration_files(root):
    skip = re.compile(r"(^|/)(node_modules|\.git|dist|build|\.next|vendor|tests?|__tests__|fixtures?)(/|$)|seed", re.I)
    files = [f for f in root.rglob("*.sql") if f.is_file() and not skip.search(rel(f))]
    # pastas de migração primeiro, cada uma em ordem de nome (001_, 002_, timestamp...)
    return sorted(files, key=lambda f: (0 if "migration" in rel(f).lower() else 1, str(f.parent), f.name))


def rls(root):
    import psycopg  # instalado no workflow
    files = migration_files(root)
    info = {"checked": False, "applied": 0, "failed": 0, "tables_without_rls": [], "tables_with_rls": [], "errors": []}
    if not files:
        tools["postgres"] = "sem migrações SQL"
        return info
    dsn = os.environ.get("PG_DSN", "postgresql://postgres:postgres@localhost:5432/postgres")
    with psycopg.connect(dsn, autocommit=True) as c:
        c.execute(STUBS)
        for f in files:
            sql = f.read_text(errors="ignore")
            try:
                with c.transaction():
                    c.execute(sql)
                info["applied"] += 1
            except Exception as e:
                info["failed"] += 1
                info["errors"].append(f"{rel(f)}: {str(e).splitlines()[0][:160]}")
        user = "schemaname not in ('pg_catalog','information_schema','auth','storage','extensions','pg_toast')"
        rows = c.execute(f"select tablename, rowsecurity, schemaname from pg_tables where {user} order by 3, 1").fetchall()
        pol = {t: n for t, n in c.execute(f"select tablename, count(*) from pg_policies where {user} group by 1").fetchall()}
        open_pol = c.execute(f"select tablename, policyname from pg_policies where {user} and (qual='true' or with_check='true') and 'anon' = any(roles)").fetchall()
        grants = {t for (t,) in c.execute("select distinct table_name from information_schema.role_table_grants where table_schema not in ('pg_catalog','information_schema','auth','storage','extensions') and grantee in ('anon','authenticated')").fetchall()}
    info["checked"] = True
    for t, on, sch in rows:
        (info["tables_with_rls"] if on else info["tables_without_rls"]).append(t)
        if on and not pol.get(t):
            add("postgres", "baixa", f"Tabela {t} com RLS ligado mas sem nenhuma política", "banco (migrações aplicadas)", None,
                f"{t}: rowsecurity=true, 0 políticas",
                "Sem política ninguém (fora o servidor) lê a tabela. Se for de propósito, ok; senão crie as políticas.",
                rule="rls-no-policy", category="configuracao")
        if not on and t in grants:
            add("postgres", "critica", f"Tabela {t} sem RLS e liberada para anon/authenticated", "banco (migrações aplicadas)", None,
                f"GRANT para anon/authenticated em {t}, rowsecurity=false",
                f"Qualquer visitante com a chave pública lê e altera {t}. Ative o RLS e crie políticas já.",
                rule="rls-open-grant", category="configuracao")
    for t, p in open_pol:
        add("postgres", "alta", f"Política '{p}' em {t} libera tudo para visitantes (anon)", "banco (migrações aplicadas)", None,
            f"{t}.{p}: using/with check = true para anon",
            "Restrinja a política (ex.: auth.uid() = user_id) ou tire o papel anon.", rule="policy-open", category="configuracao")
    tools["postgres"] = f"{info['applied']}/{len(files)} migrações aplicadas · {len(info['tables_without_rls'])} tabela(s) sem RLS"
    return info


# ---------- 6. teste no site publicado (sem gravar nada) ----------
def http(url, method="GET", body=None, headers=None, timeout=20):
    req = urllib.request.Request(url, data=body, method=method, headers={"User-Agent": UA, **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, dict(r.headers), r.read(4000)
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read(4000) if e.fp else b""
    except Exception as e:
        return 0, {}, str(e).encode()


SENSITIVE = [
    ("/.env", rb"[A-Z_]{3,}=", "Arquivo .env público"), ("/.env.local", rb"[A-Z_]{3,}=", "Arquivo .env.local público"),
    ("/.git/config", rb"\[core\]", "Pasta .git pública (dá para baixar o código)"),
    ("/.DS_Store", rb"Bud1", "Arquivo .DS_Store público (lista arquivos)"),
    ("/swagger.json", rb"\"(swagger|openapi)\"", "Documentação da API aberta"), ("/openapi.json", rb"\"openapi\"", "Documentação da API aberta"),
    ("/api/graphql?query=%7B__schema%7Btypes%7Bname%7D%7D%7D", rb"__schema|\"types\"", "GraphQL com introspecção aberta"),
    ("/phpinfo.php", rb"phpinfo\(\)|PHP Version", "phpinfo exposto"), ("/server-status", rb"Apache Server Status", "server-status exposto"),
    ("/backup.zip", None, "Backup .zip público"), ("/db.sql", rb"CREATE TABLE|INSERT INTO", "Dump do banco público"),
    ("/.vscode/settings.json", rb"\{", "Configuração do editor pública"), ("/config.json", rb"(secret|password|apikey|api_key)", "config.json com segredo"),
]
HEADERS = {
    "strict-transport-security": ("alta", "HSTS ausente: o navegador aceita a versão sem HTTPS", "Envie Strict-Transport-Security: max-age=63072000; includeSubDomains; preload"),
    "content-security-policy": ("media", "CSP ausente: um XSS roda qualquer script", "Crie uma Content-Security-Policy (comece com default-src 'self')."),
    "x-content-type-options": ("baixa", "X-Content-Type-Options ausente", "Envie X-Content-Type-Options: nosniff"),
    "referrer-policy": ("baixa", "Referrer-Policy ausente (endereços vazam para outros sites)", "Envie Referrer-Policy: strict-origin-when-cross-origin"),
}


def probe(url, routes):
    url = url.rstrip("/") + "/"
    res = {"url": url, "open": [], "closed": []}
    st, h, _ = http(url)
    if not st:
        tools["site"] = "fora do ar ou bloqueou o teste"
        return res
    hl = {k.lower(): v for k, v in h.items()}
    for k, (sev, title, fix) in HEADERS.items():
        if k not in hl and not (k == "x-frame-options"):
            add("site", sev, title, url, None, f"GET / → {st}, sem {k}", fix, rule=f"hdr-{k}", category="configuracao")
    if "x-frame-options" not in hl and "frame-ancestors" not in hl.get("content-security-policy", ""):
        add("site", "baixa", "Site pode ser embutido em outro (clickjacking)", url, None, "sem X-Frame-Options nem frame-ancestors",
            "Envie X-Frame-Options: DENY ou CSP frame-ancestors 'none'.", rule="hdr-frame", category="configuracao")
    for c in [v for k, v in h.items() if k.lower() == "set-cookie"]:
        low = c.lower()
        if "httponly" not in low or "secure" not in low:
            add("site", "media", f"Cookie sem HttpOnly/Secure: {c.split('=')[0]}", url, None, c[:120],
                "Marque cookies de sessão com HttpOnly; Secure; SameSite=Lax.", rule="cookie-flags", category="configuracao")
    for path, sig, title in SENSITIVE:
        s, hh, body = http(urljoin(url, path.lstrip("/")))
        ctype = {k.lower(): v for k, v in hh.items()}.get("content-type", "")
        if s == 200 and (sig is None and "zip" in ctype or sig and re.search(sig, body or b"") and "text/html" not in ctype):
            add("site", "critica" if path.startswith(("/.env", "/.git", "/db", "/backup")) else "alta", title, url + path.lstrip("/"),
                None, f"GET {path} → 200", "Bloqueie esse caminho no servidor/CDN e tire o arquivo da pasta pública.", rule="exposed-file", category="configuracao")
    s, hh, _ = http(urljoin(url, "api/"), "OPTIONS", headers={"Origin": "https://atacante.example", "Access-Control-Request-Method": "POST"})
    hh = {k.lower(): v for k, v in hh.items()}
    if hh.get("access-control-allow-origin") in ("https://atacante.example",) and hh.get("access-control-allow-credentials") == "true":
        add("site", "alta", "CORS aceita qualquer site com cookies", url + "api/", None, "Allow-Origin reflete a origem + Allow-Credentials: true",
            "Liste só os seus domínios em Access-Control-Allow-Origin.", rule="cors-reflect", category="configuracao")
    for r in routes[:80]:
        path = re.sub(r"\[\.\.\.[^\]]+\]|\[[^\]]+\]|:[A-Za-z_]+|\{[^}]+\}|\$[A-Za-z_]+", "teste", r.get("path", "/"))
        if "*" in path:
            continue
        methods = [m for m in r.get("methods", ["GET"]) if m != "ANY"] or ["GET"]
        for m in methods[:2]:
            if m in ("GET", "HEAD"):
                s, _, _ = http(urljoin(url, path.lstrip("/")), m)
            else:  # corpo inválido de propósito: o servidor tem que recusar antes de gravar
                s, _, _ = http(urljoin(url, path.lstrip("/")), m, b"{", {"Content-Type": "application/json"})
            item = {"method": m, "path": r.get("path"), "status": s}
            if s in (401, 403):
                res["closed"].append(item)
            elif m in ("GET", "HEAD") and 200 <= s < 300 and r.get("needs_auth"):
                res["open"].append(item)
            time.sleep(0.3)
    tools["site"] = f"{len(res['open'])} rota(s) abertas sem login · {len(res['closed'])} fechadas"
    return res


# ---------- 7. Strix (IA atacando) ----------
def strix(url):
    if not shutil.which("strix"):
        note("instalando o Strix na máquina do GitHub")
        run([sys.executable, "-m", "pip", "install", "-q", "strix-agent"], timeout=600)
    if not shutil.which("strix"):
        tools["strix"] = "não instalou"
        return {"ran": False}
    env = {**os.environ, "STRIX_LLM": "openai/nexus-auto", "LLM_API_BASE": f"{BASE}/api/public/v1",
           "LLM_API_KEY": f"{JOB_ID}.{TOKEN}"}
    note(f"Strix começou o ataque em {url} (até 40 min)")
    r = run_live(["strix", "-n", "--target", url, "--scan-mode", "quick"], 40 * 60, "Strix", env=env, cwd=str(WORK))
    report = []
    for f in sorted((WORK / "strix_runs").rglob("*")) if (WORK / "strix_runs").exists() else []:
        if f.is_file() and f.suffix in (".md", ".txt") and f.stat().st_size < 150_000:
            report.append(f"### {f.name}\n\n{f.read_text(errors='ignore')}")
    text = "\n\n".join(report)[:60_000]
    if r.returncode == 2:
        add("strix", "alta", "Strix (IA atacante) conseguiu explorar o site — veja o relatório", url, None,
            text[:300], "Leia o relatório do Strix no item 'Ataque com IA' e corrija cada prova de conceito.", rule="strix", category="codigo")
    tools["strix"] = {0: "sem achados", 2: "achou vulnerabilidades"}.get(r.returncode, f"erro ({r.returncode})")
    return {"ran": True, "summary": text}


def nexus_scanner(root):
    """Mesmo scanner do Security Lab (achados, rotas, barreiras) + revisão por IA com segunda conferência."""
    here = Path(__file__).resolve().parent.parent
    tsx = here / "nexus-build" / "node_modules" / ".bin" / "tsx"
    cmd = [str(tsx)] if tsx.exists() else ["npx", "--yes", "tsx"]
    r = run(cmd + [str(here / "nexus-build" / "audit.ts"), str(root), "--ai"], timeout=600)
    data = json.loads(r.stdout[r.stdout.index("{"):])
    res = {"findings": data.get("findings", []), "surface": data.get("surface", []), "defenses": data.get("defenses", []),
           "files": data.get("files", 0), "ai": [], "aiModel": None}
    tools["scanner"] = f"{len(res['findings'])} achado(s) · {len(res['surface'])} rota(s)"
    files = data.get("aiFiles") or []
    if files:
        stage("IA revisando o código")
        try:
            ai = json.loads(call(API, "POST", json.dumps({"op": "sec_ai", "files": files[:10]}).encode(), {"Content-Type": "application/json"}, timeout=600))
            res["ai"] = [dict(f, id=f"a{i+1}") for i, f in enumerate(ai.get("findings") or [])]
            res["aiModel"] = ai.get("model")
            tools["ia"] = f"{len(res['ai'])} achado(s) confirmados pela segunda IA" + (f" ({ai.get('model')})" if ai.get("model") else "")
        except Exception as e:
            tools["ia"] = f"falhou: {str(e)[:120]}"
    return res


def scanner_routes(found):
    out = []
    for f in found:
        if f.get("rule") in ("route-no-auth", "admin-open"):
            m = re.match(r"^([A-Z,]+)\s+(\S+)", f.get("evidence", ""))
            if m:
                out.append({"methods": m.group(1).split(","), "path": m.group(2), "needs_auth": True})
    return out[:80]


def link_only(info, out):
    url = info.get("url")
    if not url:
        raise RuntimeError("sem endereço para testar")
    WORK.mkdir(parents=True, exist_ok=True)
    stage("testando o site")
    try:
        out["probe"] = probe(url, info.get("routes") or [])
        note(f"teste de exposição: {tools.get('site', 'feito')}")
    except Exception as e:
        tools["site"] = f"falhou: {str(e)[:120]}"
        note(tools["site"])
    if info.get("ai_attack"):
        stage("IA atacando")
        try:
            out["strix"] = strix(url)
        except Exception as e:
            tools["strix"] = f"falhou: {str(e)[:120]}"
    out["findings"] = findings
    note(f"terminou: {len(findings)} achado(s); montando o relatório")
    shutil.rmtree(WORK, ignore_errors=True)
    call(API, "PUT", json.dumps(out).encode(), {"Content-Type": "application/json"}, timeout=120)
    print("ok:", json.dumps(tools, ensure_ascii=False))


def main():
    info = json.loads(call(API))
    out = {"findings": [], "tools": tools}
    if info.get("link_only"):
        # V48: só o link — nada de código; testa o site publicado e (se pedido) a IA ataca
        link_only(info, out)
        return
    stage("abrindo o projeto")
    root = unpack()
    for name, fn in (("gitleaks", gitleaks), ("semgrep", semgrep), ("osv-scanner", osv), ("trivy", trivy)):
        stage(name)
        try:
            fn(root)
        except Exception as e:
            tools[name] = f"falhou: {str(e)[:120]}"
    stage("banco de teste")
    try:
        out["rls"] = rls(root)
    except Exception as e:
        tools["postgres"] = f"falhou: {str(e)[:120]}"
    if info.get("scanner"):
        stage("scanner da Nexus")
        try:
            out["scanner"] = nexus_scanner(root)
            if not info.get("routes"):
                info["routes"] = scanner_routes(out["scanner"]["findings"])
        except Exception as e:
            tools["scanner"] = f"falhou: {str(e)[:120]}"
    if info.get("url"):
        stage("testando o site")
        try:
            out["probe"] = probe(info["url"], info.get("routes") or [])
        except Exception as e:
            tools["site"] = f"falhou: {str(e)[:120]}"
        if info.get("ai_attack"):
            stage("IA atacando")
            try:
                out["strix"] = strix(info["url"])
            except Exception as e:
                tools["strix"] = f"falhou: {str(e)[:120]}"
    out["findings"] = findings
    shutil.rmtree(WORK, ignore_errors=True)  # não fica cópia do código do cliente
    call(API, "PUT", json.dumps(out).encode(), {"Content-Type": "application/json"}, timeout=120)
    print("ok:", json.dumps(tools, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        try:
            call(API, "POST", json.dumps({"stage": "falhou", "error": str(e)[:300]}).encode(), {"Content-Type": "application/json"})
        finally:
            shutil.rmtree(WORK, ignore_errors=True)
        sys.exit(1)
