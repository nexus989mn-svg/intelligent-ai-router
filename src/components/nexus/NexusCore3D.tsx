// Núcleo 3D da Nexus (three.js): galáxia de partículas douradas/ciano em espiral, anéis orbitais
// e um núcleo poliédrico girando. Reage às requisições (pulseKey) e ao ponteiro (parallax).
// Leve: DPR limitado, poucas partículas no celular, pausa fora da tela/aba oculta,
// quadro estático com "menos movimento" e volta ao fundo 2D se o WebGL não existir.
import { useEffect, useRef, useState } from "react";
import { NexusCosmos } from "./NexusCosmos";
import { frameGate, weakDevice } from "./fx-gate";

export interface NexusCore3DProps {
  className?: string;
  /** muda a cada atividade → o núcleo acelera e brilha */
  pulseKey?: number | string;
  /** 0..1: brilho geral (use menos atrás de texto) */
  intensity?: number;
  /** posição do núcleo na tela (-1..1) */
  offsetX?: number;
  offsetY?: number;
  /** câmera mais perto = núcleo maior */
  zoom?: number;
}

export function NexusCore3D({
  className = "",
  pulseKey,
  intensity = 1,
  offsetX = 0,
  offsetY = 0,
  zoom = 1,
}: NexusCore3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const boost = useRef(0);
  const first = useRef(true);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    boost.current = 1;
  }, [pulseKey]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let cleanup = () => {};

    (async () => {
      let THREE: typeof import("three");
      try {
        THREE = await import("three");
      } catch {
        setFallback(true);
        return;
      }
      if (disposed) return;

      let renderer: import("three").WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: false,
          alpha: true,
          powerPreference: "low-power",
        });
      } catch {
        setFallback(true);
        return;
      }
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      const small = Math.min(window.innerWidth, window.innerHeight) < 700;
      // fundo decorativo: resolução contida (no celular, 1x já fica nítido atrás do escurecimento)
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small || weakDevice() ? 1 : 1.25));
      renderer.setClearColor(0x000000, 0);
      host.appendChild(renderer.domElement);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      renderer.domElement.setAttribute("aria-hidden", "true");

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
      camera.position.set(0, 2.6, 9.5 / zoom);
      camera.lookAt(0, 0, 0);

      const root = new THREE.Group();
      root.rotation.x = 0.42;
      root.position.set(offsetX * 4, offsetY * 2.5, 0);
      scene.add(root);

      // textura redonda para as partículas
      const dot = document.createElement("canvas");
      dot.width = dot.height = 64;
      const dctx = dot.getContext("2d")!;
      const grad = dctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, "rgba(255,255,255,1)");
      grad.addColorStop(0.25, "rgba(255,255,255,0.85)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      dctx.fillStyle = grad;
      dctx.fillRect(0, 0, 64, 64);
      const sprite = new THREE.CanvasTexture(dot);

      // galáxia em espiral
      const COUNT = small ? 2600 : 5200;
      const pos = new Float32Array(COUNT * 3);
      const col = new Float32Array(COUNT * 3);
      const gold = new THREE.Color("#ffcf4a");
      const amber = new THREE.Color("#c98a12");
      const cyan = new THREE.Color("#5fe3ff");
      const arms = 4;
      for (let i = 0; i < COUNT; i++) {
        const r = Math.pow(Math.random(), 0.65) * 6.2 + 0.35;
        const arm = (i % arms) * ((Math.PI * 2) / arms);
        const spin = r * 0.95;
        const jitter = (Math.random() - 0.5) * (0.55 + r * 0.12);
        const a = arm + spin + jitter;
        pos[i * 3] = Math.cos(a) * r + (Math.random() - 0.5) * 0.25;
        pos[i * 3 + 1] = (Math.random() - 0.5) * (0.5 - r * 0.04);
        pos[i * 3 + 2] = Math.sin(a) * r + (Math.random() - 0.5) * 0.25;
        const c =
          r < 1.6
            ? gold.clone().lerp(new THREE.Color("#fff3c4"), 0.5)
            : Math.random() < 0.28
              ? cyan
              : Math.random() < 0.5
                ? gold
                : amber;
        col[i * 3] = c.r;
        col[i * 3 + 1] = c.g;
        col[i * 3 + 2] = c.b;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({
        size: small ? 0.075 : 0.06,
        map: sprite,
        vertexColors: true,
        transparent: true,
        opacity: 0.95 * intensity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      });
      const galaxy = new THREE.Points(geo, mat);
      root.add(galaxy);

      // poeira de fundo (estrelas)
      const STARS = small ? 500 : 1100;
      const spos = new Float32Array(STARS * 3);
      for (let i = 0; i < STARS; i++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(14 + Math.random() * 18);
        spos.set([v.x, v.y, v.z], i * 3);
      }
      const sgeo = new THREE.BufferGeometry();
      sgeo.setAttribute("position", new THREE.BufferAttribute(spos, 3));
      const stars = new THREE.Points(
        sgeo,
        new THREE.PointsMaterial({
          size: 0.08,
          map: sprite,
          color: 0x9fdcff,
          transparent: true,
          opacity: 0.45 * intensity,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      scene.add(stars);

      // núcleo poliédrico + brilho
      const coreGeo = new THREE.IcosahedronGeometry(0.62, 1);
      const core = new THREE.LineSegments(
        new THREE.WireframeGeometry(coreGeo),
        new THREE.LineBasicMaterial({
          color: 0xffd23f,
          transparent: true,
          opacity: 0.85 * intensity,
        }),
      );
      root.add(core);
      const inner = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.34, 0),
        new THREE.MeshBasicMaterial({
          color: 0x5fe3ff,
          wireframe: true,
          transparent: true,
          opacity: 0.7 * intensity,
        }),
      );
      root.add(inner);
      const glowSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: sprite,
          color: 0xffcc33,
          transparent: true,
          opacity: 0.9 * intensity,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      glowSprite.scale.set(3.2, 3.2, 1);
      root.add(glowSprite);

      // anéis orbitais
      const rings: import("three").Mesh[] = [];
      [
        { r: 1.5, tilt: [0.2, 0, 0.1], color: 0xffd23f, op: 0.55 },
        { r: 2.4, tilt: [-0.5, 0.3, 0], color: 0x5fe3ff, op: 0.35 },
        { r: 3.6, tilt: [0.9, -0.2, 0.3], color: 0xffd23f, op: 0.22 },
      ].forEach((cfg) => {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(cfg.r, 0.008, 6, 160),
          new THREE.MeshBasicMaterial({
            color: cfg.color,
            transparent: true,
            opacity: cfg.op * intensity,
          }),
        );
        ring.rotation.set(cfg.tilt[0] + Math.PI / 2, cfg.tilt[1], cfg.tilt[2]);
        root.add(ring);
        rings.push(ring);
      });

      // satélites nos anéis
      const sats = rings.map((ring, i) => {
        const s = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: sprite,
            color: i === 1 ? 0x5fe3ff : 0xffe27a,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        s.scale.set(0.35, 0.35, 1);
        ring.add(s);
        return s;
      });

      const resize = () => {
        const w = host.clientWidth || 1;
        const h = host.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        // em telas estreitas afasta a câmera para caber a galáxia
        camera.position.z = (w / h < 0.8 ? 12.5 : 9.5) / zoom;
        camera.updateProjectionMatrix();
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(host);

      let mx = 0,
        my = 0;
      const onMove = (e: PointerEvent) => {
        mx = (e.clientX / window.innerWidth - 0.5) * 2;
        my = (e.clientY / window.innerHeight - 0.5) * 2;
      };
      window.addEventListener("pointermove", onMove, { passive: true });

      let visible = true;
      const io = new IntersectionObserver(([en]) => (visible = en.isIntersecting));
      io.observe(host);

      let raf = 0;
      let last = performance.now();
      let t = 0;
      const gate = frameGate();
      const frame = (now: number) => {
        if (visible && !document.hidden && gate(now)) {
          const dt = Math.min(0.06, (now - last) / 1000);
          last = now;
          const b = boost.current;
          boost.current = Math.max(0, b - dt * 0.5);
          t += dt * (1 + b * 4);
          galaxy.rotation.y = t * 0.06;
          core.rotation.set(t * 0.35, t * 0.5, 0);
          inner.rotation.set(-t * 0.6, t * 0.4, 0);
          rings.forEach((r, i) => (r.rotation.z = t * (0.15 + i * 0.07) * (i % 2 ? -1 : 1)));
          sats.forEach((s, i) => {
            const rr = [1.5, 2.4, 3.6][i];
            const a = t * (0.8 - i * 0.2);
            s.position.set(Math.cos(a) * rr, Math.sin(a) * rr, 0);
          });
          const pulse = 1 + Math.sin(t * 2.2) * 0.06 + b * 0.6;
          glowSprite.scale.set(3.2 * pulse, 3.2 * pulse, 1);
          stars.rotation.y = t * 0.01;
          root.rotation.y += (mx * 0.25 - root.rotation.y) * 0.04;
          root.rotation.x += (0.42 + my * 0.12 - root.rotation.x) * 0.04;
          renderer.render(scene, camera);
        } else if (now - last > 200) last = now - 50; // ao voltar da pausa, sem salto na animação
        raf = requestAnimationFrame(frame);
      };
      if (reduce) {
        t = 6;
        galaxy.rotation.y = 0.4;
        renderer.render(scene, camera);
      } else {
        raf = requestAnimationFrame(frame);
      }

      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        io.disconnect();
        window.removeEventListener("pointermove", onMove);
        scene.traverse((o: any) => {
          o.geometry?.dispose?.();
          if (o.material)
            (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) =>
              m.dispose?.(),
            );
        });
        sprite.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();

    return () => {
      disposed = true;
      cleanup();
    };
  }, [intensity, offsetX, offsetY, zoom]);

  if (fallback) return <NexusCosmos className={className} intensity={intensity} />;
  return <div ref={hostRef} className={`pointer-events-none ${className}`} aria-hidden="true" />;
}
