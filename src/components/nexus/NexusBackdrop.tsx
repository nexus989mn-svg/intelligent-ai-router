// Fundo cinematográfico fixo usado em todas as telas logadas: núcleo 3D + cascata de código.
// O usuário pode desligar os efeitos (economia de bateria) — preferência salva no navegador.
import { useEffect, useState } from "react";
import { NexusCore3D } from "./NexusCore3D";
import { NexusCosmos } from "./NexusCosmos";

const KEY = "nexus:fx";

export function useFxEnabled(): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(true);
  useEffect(() => {
    try {
      setOn(localStorage.getItem(KEY) !== "off");
    } catch {
      /* sem storage */
    }
    const onChange = () => {
      try {
        setOn(localStorage.getItem(KEY) !== "off");
      } catch {
        /* */
      }
    };
    window.addEventListener("nexus-fx", onChange);
    return () => window.removeEventListener("nexus-fx", onChange);
  }, []);
  const set = (v: boolean) => {
    try {
      localStorage.setItem(KEY, v ? "on" : "off");
    } catch {
      /* */
    }
    setOn(v);
    window.dispatchEvent(new Event("nexus-fx"));
  };
  return [on, set];
}

export function NexusBackdrop({
  pulseKey,
  intensity = 0.85,
  offsetX = 0,
  offsetY = 0,
  zoom = 1,
  shade = 0.55,
}: {
  pulseKey?: number | string;
  intensity?: number;
  offsetX?: number;
  offsetY?: number;
  zoom?: number;
  /** escurecimento por cima (0 = nada, 1 = preto) para legibilidade */
  shade?: number;
}) {
  const [fx] = useFxEnabled();
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,oklch(0.2_0.03_85/0.55),transparent_60%),radial-gradient(ellipse_at_80%_90%,oklch(0.2_0.04_220/0.45),transparent_55%)]" />
      {fx ? (
        <>
          <NexusCosmos
            className="absolute inset-0 h-full w-full opacity-60"
            cx={0.5 + offsetX * 0.25}
            cy={0.5 + offsetY * 0.25}
            intensity={0.45}
          />
          <NexusCore3D
            className="absolute inset-0 h-full w-full"
            pulseKey={pulseKey}
            intensity={intensity}
            offsetX={offsetX}
            offsetY={offsetY}
            zoom={zoom}
          />
        </>
      ) : null}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at center, oklch(0.11 0.004 250 / ${shade * 0.45}) 0%, oklch(0.11 0.004 250 / ${Math.min(0.95, shade + 0.3)}) 100%)`,
        }}
      />
    </div>
  );
}
