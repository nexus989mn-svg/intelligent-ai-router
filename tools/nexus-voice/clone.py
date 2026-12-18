# Clonagem de voz em português (OmniVoice pt-BR) para a Nexus. Roda no GitHub Actions, sem GPU.
# Variáveis: JOB_ID e JOB_TOKEN (vêm da Nexus no disparo), NEXUS_URL e VOICE_MODEL (opcionais).
import json, os, re, subprocess, sys, time, urllib.request

NEXUS = os.environ.get("NEXUS_URL", "https://intelligent-ai-router.lovable.app").rstrip("/")
TOKEN = os.environ.get("JOB_TOKEN", "")
JOB = os.environ.get("JOB_ID", "")
MODEL = os.environ.get("VOICE_MODEL", "edwixx/omnivoice-brpt-v15")


UA = "Mozilla/5.0 (X11; Linux x86_64) nexus-voice/1.0"


def call(method, body=None, ctype="application/json", extra=""):
    data = body if isinstance(body, (bytes, bytearray)) else (json.dumps(body).encode() if body is not None else None)
    headers = {"Authorization": "Bearer " + TOKEN, "User-Agent": UA}
    if data is not None:
        headers["Content-Type"] = ctype
    req = urllib.request.Request(f"{NEXUS}/api/public/film/job?id={JOB}{extra}", data=data, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=180) as r:
        return r.read()


def api(method, body=None, ctype="application/json"):
    t = call(method, body, ctype)
    return json.loads(t) if t else {}


def stage(s, **kw):
    try:
        api("POST", {"stage": s, **kw})
    except Exception as e:  # etapa é só informativa
        print("etapa não enviada:", e, file=sys.stderr)


def sentences(text, limit=280):
    """Frases curtas: o modelo clona melhor e não perde palavras."""
    parts, cur = [], ""
    for s in re.split(r"(?<=[.!?…])\s+", text.strip()):
        if len(cur) + len(s) + 1 <= limit:
            cur = f"{cur} {s}".strip()
        else:
            if cur:
                parts.append(cur)
            while len(s) > limit:
                cut = s.rfind(",", 0, limit)
                cut = cut if cut > limit // 2 else limit
                parts.append(s[:cut].strip())
                s = s[cut:].lstrip(", ")
            cur = s
    if cur:
        parts.append(cur)
    return parts


def main():
    t0 = time.time()
    job = api("GET")
    stage("baixando a voz")
    with open("ref_in", "wb") as f:
        f.write(call("GET", extra="&asset=ref"))
    # amostra limpa: mono, 24 kHz, no máximo 12 s (mais que isso piora o clone)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "ref_in", "-ac", "1", "-ar", "24000", "-t", "12", "ref.wav"], check=True)
    stage("carregando o modelo")
    import numpy as np, soundfile as sf, torch
    from omnivoice import OmniVoice

    torch.set_num_threads(os.cpu_count() or 4)
    model = OmniVoice.from_pretrained(MODEL, device_map="cpu", dtype=torch.float32)
    prompt = model.create_voice_clone_prompt(ref_audio="ref.wav")
    stage("gerando a fala")
    out = []
    gap = np.zeros(int(24000 * 0.25), dtype=np.float32)
    for i, s in enumerate(sentences(job["text"])):
        stage("gerando a fala", attempt=i + 1)
        try:
            a = model.generate(text=s, voice_clone_prompt=prompt, language=job.get("language") or "pt")
        except TypeError:  # versão sem o parâmetro language
            a = model.generate(text=s, voice_clone_prompt=prompt)
        out += [np.asarray(a[0], dtype=np.float32), gap]
    sf.write("out.wav", np.concatenate(out), 24000)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "out.wav", "-codec:a", "libmp3lame", "-q:a", "3", "out.mp3"], check=True)
    stage("enviando", seconds=round(time.time() - t0))
    with open("out.mp3", "rb") as f:
        api("PUT", f.read(), "audio/mpeg")
    print(f"voz entregue em {time.time() - t0:.0f}s")


if __name__ == "__main__":
    if not TOKEN or not JOB:
        sys.exit("faltam JOB_TOKEN ou JOB_ID")
    try:
        main()
    except Exception as e:
        try:
            api("POST", {"stage": "falhou", "error": str(e)[:500]})
        finally:
            raise
