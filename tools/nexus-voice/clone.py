# Clonagem de voz em português (OmniVoice pt-BR) para a Nexus. Roda no GitHub Actions, sem GPU.
# Variáveis: JOB_ID e JOB_TOKEN (vêm da Nexus no disparo), NEXUS_URL e VOICE_MODEL (opcionais).
import json, os, re, subprocess, sys, time, urllib.request

NEXUS = os.environ.get("NEXUS_URL", "https://intelligent-ai-router.lovable.app").rstrip("/")
TOKEN = os.environ.get("JOB_TOKEN", "")
JOB = os.environ.get("JOB_ID", "")
MODELS = {"pt": "edwixx/omnivoice-brpt-v15", "base": "k2-fsa/OmniVoice"}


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


def clean_voice(src, dst):
    """Separa a voz da música e dos efeitos (Demucs). Se falhar, segue com a amostra original."""
    try:
        import numpy as np, soundfile as sf, torch
        from demucs.apply import apply_model
        from demucs.pretrained import get_model

        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-ac", "2", "-ar", "44100", "-t", "60", "mix.wav"], check=True)
        x, sr = sf.read("mix.wav", dtype="float32", always_2d=True)
        sep = get_model("htdemucs")
        sep.eval()
        wav = torch.from_numpy(x.T.copy())
        ref = wav.mean(0)
        mean, std = ref.mean(), ref.std() + 1e-8  # mesma normalização do demucs de linha de comando
        with torch.no_grad():
            out = apply_model(sep, ((wav - mean) / std)[None], device="cpu", progress=False)[0]
        vocals = (out[sep.sources.index("vocals")] * std + mean).numpy().T
        sf.write("vocals.wav", vocals, sr)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "vocals.wav", "-ac", "1", "-ar", "24000", dst], check=True)
        return True
    except Exception as e:
        print("limpeza da voz falhou, usando a amostra como veio:", e, file=sys.stderr)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-ac", "1", "-ar", "24000", "-t", "60", dst], check=True)
        return False


def best_segment(x, sr, seconds=10.0, hop=0.05):
    """Trecho com mais fala contínua (em vez de pegar só o começo, que pode ter silêncio ou grito)."""
    import numpy as np

    n = int(hop * sr)
    if len(x) <= int(seconds * sr):
        return x
    e = np.array([np.sqrt(np.mean(x[i : i + n] ** 2)) for i in range(0, len(x) - n, n)])
    thr = max(np.percentile(e, 30), e.max() * 0.05)
    voiced = (e > thr).astype(float)
    win = int(seconds / hop)
    start = int(np.argmax(np.convolve(voiced, np.ones(win), "valid")))
    seg = x[start * n : (start + win) * n]
    # corta silêncio nas pontas
    ev = np.array([np.sqrt(np.mean(seg[i : i + n] ** 2)) for i in range(0, max(1, len(seg) - n), n)])
    on = np.where(ev > thr)[0]
    return seg[on[0] * n : (on[-1] + 1) * n] if len(on) else seg


def silence_fraction(path):
    """Quanto da amostra é silêncio de verdade. Voz limpa tem pausas; com música/ruído de fundo, quase nada."""
    import numpy as np, soundfile as sf

    x, sr = sf.read(path, dtype="float32")
    n = int(0.05 * sr)
    e = np.array([np.sqrt(np.mean(x[i : i + n] ** 2)) + 1e-9 for i in range(0, max(1, len(x) - n), n)])
    db = 20 * np.log10(e / (np.max(e) + 1e-9))
    return float(np.mean(db < -40))


def prep():
    """Limpeza automática da amostra de uma voz: só troca se tiver ruído ou som de fundo."""
    stage("baixando a voz")
    with open("ref_in", "wb") as f:
        f.write(call("GET", extra="&asset=ref"))
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "ref_in", "-ac", "1", "-ar", "24000", "-t", "60", "orig24.wav"], check=True)
    quiet = silence_fraction("orig24.wav")
    print(f"silêncio na amostra: {quiet:.0%}")
    if quiet >= 0.08:
        api("POST", {"stage": "sem-ruido"})
        return
    stage("limpando a amostra")
    if not clean_voice("ref_in", "clean24.wav"):
        raise RuntimeError("não deu para separar a voz do fundo")
    # volume padrão e sem estourar
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "clean24.wav", "-af", "loudnorm=I=-18:TP=-2", "-ar", "24000", "-ac", "1", "clean.wav"], check=True)
    stage("enviando")
    with open("clean.wav", "rb") as f:
        api("PUT", f.read(), "audio/wav")
    print("amostra limpa entregue")


def main():
    t0 = time.time()
    job = api("GET")
    if job.get("mode") == "prep":
        return prep()
    stage("baixando a voz")
    with open("ref_in", "wb") as f:
        f.write(call("GET", extra="&asset=ref"))
    import numpy as np, soundfile as sf, torch

    torch.set_num_threads(os.cpu_count() or 4)
    ref_text = (job.get("ref_text") or "").strip()
    if job.get("clean", True):
        stage("limpando a amostra")
        cleaned = clean_voice("ref_in", "ref24.wav")
    else:
        cleaned = False
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "ref_in", "-ac", "1", "-ar", "24000", "-t", "60", "ref24.wav"], check=True)
    x, sr = sf.read("ref24.wav", dtype="float32")
    # com o texto da amostra, usa o começo (onde o texto bate); sem texto, o melhor trecho de fala
    ref = x[: int(12 * sr)] if ref_text else best_segment(x, sr)
    sf.write("ref.wav", ref, sr)
    stage("carregando o modelo")
    from omnivoice import OmniVoice

    name = MODELS.get(job.get("engine") or "base", MODELS["base"])
    model = OmniVoice.from_pretrained(name, device_map="cpu", dtype=torch.float32)
    prompt = model.create_voice_clone_prompt(ref_audio="ref.wav", ref_text=ref_text) if ref_text else model.create_voice_clone_prompt(ref_audio="ref.wav")
    print(f"modelo {name}, amostra {len(ref) / sr:.1f}s, limpa={cleaned}")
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
