// Converte qualquer áudio que o navegador saiba tocar (WhatsApp .opus/.ogg, .m4a, .mp3,
// .webm do microfone, .wav) em WAV PCM 16-bit mono, limpo e com duração controlada.
// É o formato que os clonadores gratuitos (XTTS, Chatterbox, F5) leem sem erro.

export interface WavResult {
  blob: Blob;
  seconds: number;
  originalSeconds: number;
}

const TARGET_RATE = 24_000;

function trimSilence(data: Float32Array, rate: number, threshold = 0.012) {
  const win = Math.floor(rate * 0.02);
  const loud = (i: number) => {
    let peak = 0;
    for (let k = i; k < Math.min(data.length, i + win); k++)
      peak = Math.max(peak, Math.abs(data[k]));
    return peak > threshold;
  };
  let start = 0;
  while (start < data.length && !loud(start)) start += win;
  let end = data.length;
  while (end > start && !loud(Math.max(0, end - win))) end -= win;
  const pad = Math.floor(rate * 0.15);
  return data.subarray(Math.max(0, start - pad), Math.min(data.length, end + pad));
}

function encodeWav(samples: Float32Array, rate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  str(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let o = 44;
  for (let i = 0; i < samples.length; i++, o += 2) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

export async function audioToCleanWav(input: Blob, maxSeconds = 30): Promise<WavResult> {
  const Ctx: typeof AudioContext =
    (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!Ctx) throw new Error("Este navegador não consegue ler áudio");
  const ctx = new Ctx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await input.arrayBuffer());
  } catch {
    throw new Error(
      "Não consegui ler esse arquivo de áudio. Tente .mp3, .wav, .m4a ou áudio do WhatsApp.",
    );
  } finally {
    ctx.close().catch(() => {});
  }
  const originalSeconds = decoded.duration;

  // mono + reamostragem para 24 kHz
  const frames = Math.ceil(decoded.duration * TARGET_RATE);
  const off = new OfflineAudioContext(1, Math.max(1, frames), TARGET_RATE);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const rendered = await off.startRendering();
  let data = trimSilence(rendered.getChannelData(0), TARGET_RATE);
  const max = Math.floor(maxSeconds * TARGET_RATE);
  if (data.length > max) data = data.subarray(0, max);

  // normaliza o pico para ~-1 dB
  let peak = 0;
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  const out = new Float32Array(data.length);
  const gain = peak > 0 ? 0.89 / peak : 1;
  for (let i = 0; i < data.length; i++) out[i] = data[i] * gain;

  return { blob: encodeWav(out, TARGET_RATE), seconds: out.length / TARGET_RATE, originalSeconds };
}
