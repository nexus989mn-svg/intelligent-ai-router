// Nexo — mascote oficial da Nexus IA (criatura original).
// Três formas: idle (flutuando), thinking (vórtice girando), working (cauda de código ativa).
// Mais "error" para falhas. Tudo em SVG + CSS: leve, sem imagens externas.
import { useId } from "react";

export type NexoState = "idle" | "thinking" | "working" | "error";

interface NexoProps {
  size?: number;
  state?: NexoState;
  className?: string;
  title?: string;
  /** desliga a sombra/órbita externa para usos pequenos (ícones) */
  compact?: boolean;
}

export function NexoMascot({
  size = 120,
  state = "idle",
  className = "",
  title = "Nexo, mascote da Nexus IA",
  compact = false,
}: NexoProps) {
  const uid = useId().replace(/:/g, "");
  const g = (n: string) => `${n}-${uid}`;
  const eye = state === "error" ? "#ff6b5e" : "#5fe3ff";

  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      role="img"
      aria-label={title}
      className={`nexo nexo--${state} ${className}`}
    >
      <defs>
        <radialGradient id={g("body")} cx="45%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#2a2824" />
          <stop offset="55%" stopColor="#121110" />
          <stop offset="100%" stopColor="#050505" />
        </radialGradient>
        <linearGradient id={g("gold")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffe27a" />
          <stop offset="50%" stopColor="#f5c02e" />
          <stop offset="100%" stopColor="#b8860b" />
        </linearGradient>
        <radialGradient id={g("core")} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff6c9" />
          <stop offset="35%" stopColor="#ffd23f" />
          <stop offset="100%" stopColor="#ffd23f" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={g("eye")} cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="30%" stopColor={eye} />
          <stop offset="100%" stopColor={state === "error" ? "#7a1d16" : "#0a5a73"} />
        </radialGradient>
        <filter id={g("glow")} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {!compact && (
        <ellipse
          className="nexo-shadow"
          cx="60"
          cy="112"
          rx="22"
          ry="3.5"
          fill="#ffd23f"
          opacity="0.18"
        />
      )}

      <g className="nexo-float">
        {/* Cauda: vira cascata de código */}
        <path
          d="M78 86 C 96 90, 104 78, 98 66 C 95 60, 101 56, 106 60"
          fill="none"
          stroke={`url(#${g("gold")})`}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <g className="nexo-code" fill="#5fe3ff">
          <rect x="104" y="64" width="2.2" height="4" rx="1" />
          <rect x="107.5" y="70" width="2.2" height="3" rx="1" />
          <rect x="104.5" y="76" width="2.2" height="5" rx="1" />
          <rect x="108" y="83" width="2.2" height="3" rx="1" />
          <rect x="105" y="89" width="2.2" height="4" rx="1" />
        </g>

        {/* Orelhas-antena (formam o N com a linha diagonal da testa) */}
        <path
          d="M34 44 L30 12 L48 34 Z"
          fill={`url(#${g("body")})`}
          stroke={`url(#${g("gold")})`}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M86 44 L90 12 L72 34 Z"
          fill={`url(#${g("body")})`}
          stroke={`url(#${g("gold")})`}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <circle
          className="nexo-tip"
          cx="30"
          cy="12"
          r="2.6"
          fill="#ffd23f"
          filter={`url(#${g("glow")})`}
        />
        <circle
          className="nexo-tip"
          cx="90"
          cy="12"
          r="2.6"
          fill="#ffd23f"
          filter={`url(#${g("glow")})`}
        />

        {/* Corpo: gota arredondada */}
        <path
          d="M60 26 C 84 26, 96 44, 94 66 C 92 88, 78 98, 60 98 C 42 98, 28 88, 26 66 C 24 44, 36 26, 60 26 Z"
          fill={`url(#${g("body")})`}
          stroke={`url(#${g("gold")})`}
          strokeWidth="2.2"
        />

        {/* N na testa: pernas das orelhas ligadas pela diagonal */}
        <path
          d="M46 40 L46 32 L74 40 L74 32"
          fill="none"
          stroke="#ffd23f"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.9"
        />

        {/* Circuitos dourados no corpo */}
        <g stroke="#f5c02e" strokeWidth="1.1" fill="none" opacity="0.55" strokeLinecap="round">
          <path d="M32 62 L40 62 L44 58" />
          <path d="M88 62 L80 62 L76 58" />
          <path d="M36 80 L44 80 L48 84" />
          <path d="M84 80 L76 80 L72 84" />
        </g>
        <g fill="#f5c02e" opacity="0.8">
          <circle cx="44" cy="58" r="1.3" />
          <circle cx="76" cy="58" r="1.3" />
          <circle cx="48" cy="84" r="1.3" />
          <circle cx="72" cy="84" r="1.3" />
        </g>

        {/* Olhos */}
        <g className="nexo-eyes">
          <ellipse cx="47" cy="55" rx="8.5" ry="9.5" fill={`url(#${g("eye")})`} />
          <ellipse cx="73" cy="55" rx="8.5" ry="9.5" fill={`url(#${g("eye")})`} />
          <circle cx="44" cy="51" r="2.4" fill="#fff" />
          <circle cx="70" cy="51" r="2.4" fill="#fff" />
          {state === "thinking" && (
            <g fill="#ffd23f">
              <circle cx="50" cy="58" r="1.2" />
              <circle cx="76" cy="58" r="1.2" />
            </g>
          )}
        </g>

        {/* Vórtice no peito */}
        <g className="nexo-core" transform="translate(60 83)">
          <circle r="11" fill={`url(#${g("core")})`} opacity="0.55" />
          <g className="nexo-vortex" fill="none" stroke="#ffd23f" strokeLinecap="round">
            <path d="M0 -8 A8 8 0 0 1 8 0" strokeWidth="1.6" />
            <path d="M0 8 A8 8 0 0 1 -8 0" strokeWidth="1.6" />
            <path d="M-5 -2 A5 5 0 0 1 2 -5" strokeWidth="1.2" stroke="#5fe3ff" />
            <path d="M5 2 A5 5 0 0 1 -2 5" strokeWidth="1.2" stroke="#5fe3ff" />
          </g>
          <circle r="2.2" fill="#fff6c9" filter={`url(#${g("glow")})`} />
        </g>

        {/* Boca discreta */}
        {state === "error" ? (
          <path
            d="M54 68 Q60 64 66 68"
            fill="none"
            stroke="#ff6b5e"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M55 66 Q60 70 65 66"
            fill="none"
            stroke="#5fe3ff"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.85"
          />
        )}
      </g>
    </svg>
  );
}
