import type { Media as M } from "./types";

const base = import.meta.env.BASE_URL;
export const mediaUrl = (src: string) => (!src ? "" : /^(https?:)?\/\//.test(src) || src.startsWith("data:") ? src : `${base}${src.replace(/^\/+/, "")}`);

/** Foto ou vídeo do site. Sem arquivo: um fundo em degradê (nunca imagem quebrada). */
export function Media({ media, className = "", eager = false }: { media?: M; className?: string; eager?: boolean }) {
  const src = media?.src ? mediaUrl(media.src) : "";
  if (!src) return <div className={`kit-media kit-media--empty ${className}`} role="img" aria-label={media?.alt || ""} />;
  if (/\.(mp4|webm)$/i.test(src))
    return <video className={`kit-media ${className}`} src={src} autoPlay muted loop playsInline aria-label={media?.alt} />;
  return <img className={`kit-media ${className}`} src={src} alt={media?.alt ?? ""} loading={eager ? "eager" : "lazy"} decoding="async" />;
}
