// Mascote oficial da Nexus IA: lobo cibernético geométrico (preto, dourado e ciano).
// Estados: idle (respira), thinking (olhos e núcleo pulsam), working (circuitos correndo), error (olhos vermelhos).
// O nome do componente foi mantido (NexoMascot) para não quebrar os usos existentes.
import { useId } from "react";

export type NexoState = "idle" | "thinking" | "working" | "error";

interface NexoProps {
  size?: number;
  state?: NexoState;
  className?: string;
  title?: string;
  /** sem sombra/brilho externo, para ícones pequenos */
  compact?: boolean;
}

export function NexoMascot({
  size = 120,
  state = "idle",
  className = "",
  title = "Nexus IA",
  compact = false,
}: NexoProps) {
  const uid = useId().replace(/:/g, "");
  const g = (n: string) => `${n}-${uid}`;
  const eye = state === "error" ? "#ff5a4e" : "#5fe3ff";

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
        <linearGradient id={g("gold")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffe9a0" />
          <stop offset="45%" stopColor="#e6b13a" />
          <stop offset="100%" stopColor="#8a5f0b" />
        </linearGradient>
        <linearGradient id={g("face")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#23232a" />
          <stop offset="100%" stopColor="#060608" />
        </linearGradient>
        <linearGradient id={g("facet")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.09" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={g("halo")} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffd23f" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#ffd23f" stopOpacity="0" />
        </radialGradient>
        <filter id={g("glow")} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="1.8" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {!compact && (
        <circle cx="60" cy="62" r="56" fill={`url(#${g("halo")})`} className="nexo-halo" />
      )}

      <g className="nexo-float">
        {/* silhueta da cabeça */}
        <path
          d="M28 10 L46 34 L74 34 L92 10 L98 50 L88 74 L74 92 L60 108 L46 92 L32 74 L22 50 Z"
          fill={`url(#${g("face")})`}
          stroke={`url(#${g("gold")})`}
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        {/* facetas (luz) */}
        <path d="M28 10 L46 34 L60 52 L22 50 Z" fill={`url(#${g("facet")})`} />
        <path d="M92 10 L74 34 L60 52 L98 50 Z" fill={`url(#${g("facet")})`} opacity="0.5" />
        {/* orelhas internas */}
        <path d="M31 17 L42 32 L35 38 Z" fill="#e6b13a" opacity="0.22" />
        <path d="M89 17 L78 32 L85 38 Z" fill="#e6b13a" opacity="0.22" />

        {/* linhas da estrutura */}
        <g
          fill="none"
          stroke={`url(#${g("gold")})`}
          strokeWidth="1.6"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <path d="M46 34 L60 52 L74 34" />
          <path d="M22 50 L42 58 L60 52 L78 58 L98 50" />
          <path d="M42 58 L46 92" />
          <path d="M78 58 L74 92" />
          <path d="M60 52 L60 86" />
        </g>
        {/* focinho */}
        <path
          d="M52 86 L60 97 L68 86 Z"
          fill="#0b0b0e"
          stroke={`url(#${g("gold")})`}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />

        {/* circuitos que correm quando trabalha */}
        <g
          className="nexo-code"
          fill="none"
          stroke="#5fe3ff"
          strokeWidth="1.1"
          strokeLinecap="round"
          strokeDasharray="3 5"
        >
          <path d="M32 62 L40 66 L42 78" />
          <path d="M88 62 L80 66 L78 78" />
          <path d="M60 36 L60 46" />
        </g>

        {/* olhos */}
        <g className="nexo-eyes" filter={`url(#${g("glow")})`}>
          <path d="M33 54 L49 60 L45 63 Z" fill={eye} />
          <path d="M87 54 L71 60 L75 63 Z" fill={eye} />
        </g>

        {/* núcleo dourado no focinho/testa */}
        <g className="nexo-core">
          <circle cx="60" cy="44" r="3.4" fill="#ffd23f" filter={`url(#${g("glow")})`} />
          <circle
            cx="60"
            cy="44"
            r="6.5"
            fill="none"
            stroke="#ffd23f"
            strokeOpacity="0.45"
            strokeWidth="1"
          />
        </g>
        <circle cx="60" cy="94" r="1.6" fill="#ffd23f" />
      </g>
    </svg>
  );
}
