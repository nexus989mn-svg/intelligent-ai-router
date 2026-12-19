import { useEffect, useRef, useState } from "react";
import { cinematicPose } from "@/lib/nexus/cinematic-motion";
import { animateDecoration } from "@/lib/nexus/decorative-animation";

const examples = [
  { id: "chocolate", name: "Chocolate", title: "Matéria em movimento", copy: "Bombons se abrem em camadas e fios de chocolate descem. Modelo procedural: não é uma simulação física de líquido.", recipe: "Entrada: produto inteiro. Meio: abrir os bombons para revelar recheio. Saída: reunir as peças junto da chamada principal. Tons cacau, creme e cobre; texto fora da área de movimento." },
  { id: "perfume", name: "Perfume", title: "Uma fragrância, três atos", copy: "Frasco volumétrico girando, tampa se separando e notas orbitando. Geometria didática, não uma marca real.", recipe: "Entrada: silhueta iluminada. Meio: giro controlado e tampa suspensa. Saída: notas olfativas e produto reunidos. Fundo mineral, contraste editorial e espaço negativo." },
  { id: "arquitetura", name: "Arquitetura", title: "Do volume ao espaço", copy: "Pavimentos se separam para mostrar a composição de uma casa. Maquete procedural, não projeto estrutural.", recipe: "Entrada: maquete inteira. Meio: pavimentos separados com legenda. Saída: recompor a casa e apresentar o projeto. Paleta pedra, terracota e vegetação; câmera sem atravessar paredes." },
] as const;
type Kind = typeof examples[number]["id"];

export function CinematicExamples() {
  const [kind, setKind] = useState<Kind>("chocolate");
  const [open, setOpen] = useState(false);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const example = examples.find((x) => x.id === kind)!;
  return <section className="nx-glass space-y-4 p-4" aria-label="Laboratório cinematográfico">
    <div><h2 className="font-display text-lg font-semibold">Laboratório cinematográfico</h2>
      <p className="text-sm text-muted-foreground">Exemplos técnicos para estudar movimento e 3D. Não são sites finais aprovados nem garantem o resultado de uma IA.</p></div>
    <div className="flex flex-wrap gap-2">{examples.map((x) => <button key={x.id} aria-pressed={kind === x.id} onClick={() => { setKind(x.id); setProgress(0); }} className={`rounded-lg border px-3 py-2 text-xs ${kind === x.id ? "border-primary text-primary" : "border-border text-muted-foreground"}`}>{x.name}</button>)}</div>
    <h3 className="font-display text-xl">{example.title}</h3><p className="text-xs text-muted-foreground">{example.copy}</p>
    <button onClick={() => setOpen(!open)} className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground">{open ? "Fechar demonstração 3D" : "Abrir demonstração 3D"}</button>
    {open && <>
      <Scene key={kind} kind={kind} progress={progress} paused={paused} />
      <label className="block text-xs">Explorar a cena<input aria-label="Explorar a cena" className="mt-2 w-full accent-primary" type="range" min="0" max="100" value={progress} onChange={(e) => setProgress(Number(e.target.value))} /></label>
      <button onClick={() => setPaused(!paused)} className="rounded-lg border border-border px-3 py-2 text-xs">{paused ? "Retomar movimento" : "Pausar movimento"}</button>
    </>}
    <p className="rounded-lg border border-border p-3 text-xs leading-relaxed">{example.recipe}</p>
    <p className="text-xs text-muted-foreground">Na criação: montar uma cena por vez, verificar no celular e adaptar a referência ao negócio. O código de técnica está em Estudos → Código.</p>
  </section>;
}

function Scene({ kind, progress, paused }: { kind: Kind; progress: number; paused: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const state = useRef({ progress, paused });
  const redraw = useRef(() => {});
  state.current = { progress, paused };
  useEffect(() => { redraw.current(); }, [progress, paused]);
  const [status, setStatus] = useState("Carregando cena 3D…");
  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    void import("three").then((T) => {
      if (disposed || !host.current) return;
      const el = host.current;
      const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.setClearColor(0x151217, 1);
      el.appendChild(renderer.domElement);
      renderer.domElement.setAttribute("aria-label", `Cena 3D de ${kind}`);
      const scene = new T.Scene();
      const camera = new T.PerspectiveCamera(38, 1, 0.1, 40);
      camera.position.set(5, 3.5, 7); camera.lookAt(0, 0, 0);
      scene.add(new T.HemisphereLight(0xffe7d0, 0x29223a, 2.5));
      const light = new T.DirectionalLight(0xffddb3, 4); light.position.set(3, 5, 4); scene.add(light);
      const rim = new T.DirectionalLight(0xb7caff, 3); rim.position.set(-4, 2, -3); scene.add(rim);
      const root = new T.Group(); scene.add(root);
      const parts: { position: InstanceType<typeof T.Vector3>; base: InstanceType<typeof T.Vector3>; offset: InstanceType<typeof T.Vector3> }[] = [];
      const mesh = (g: import("three").BufferGeometry, color: number, x: number, y: number, z: number, dx = 0, dy = 0, dz = 0) => {
        const m = new T.Mesh(g, new T.MeshStandardMaterial({ color, roughness: kind === "chocolate" ? 0.22 : 0.4, metalness: 0.15 }));
        m.position.set(x, y, z); root.add(m); parts.push({ position: m.position, base: m.position.clone(), offset: new T.Vector3(dx, dy, dz) }); return m;
      };
      if (kind === "chocolate") {
        for (let i = 0; i < 9; i++) {
          const x = (i % 3 - 1) * 0.85, z = (Math.floor(i / 3) - 1) * 0.85;
          mesh(new T.SphereGeometry(0.43, 24, 16), i % 2 ? 0x723c21 : 0x321a11, x, 0, z, x * 0.8, i % 2 ? 0.5 : -0.15, z * 0.8);
          mesh(new T.SphereGeometry(0.24, 20, 12), 0xd0a26c, x, 0.05, z, x * 0.3, 0.8, z * 0.3);
        }
        for (let i = 0; i < 3; i++) {
          const x = (i - 1) * 0.7;
          const curve = new T.CatmullRomCurve3([new T.Vector3(x, 2.1, 0), new T.Vector3(x + 0.15, 1.4, 0.1), new T.Vector3(x - 0.1, 0.6, 0)]);
          mesh(new T.TubeGeometry(curve, 24, 0.06, 8, false), 0x6a301b, 0, 0, 0, 0, -0.4, 0);
        }
      } else if (kind === "perfume") {
        mesh(new T.BoxGeometry(1.6, 2, 0.8), 0xaa6b38, 0, -0.2, 0);
        mesh(new T.CylinderGeometry(0.22, 0.22, 0.35, 24), 0xd8b573, 0, 1, 0);
        mesh(new T.BoxGeometry(0.9, 0.55, 0.65), 0x242329, 0, 1.4, 0, 0, 1.1, 0);
        for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; mesh(new T.SphereGeometry(0.13, 16, 12), 0xdfcaad, Math.cos(a) * 1.8, Math.sin(a), -0.4, Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0); }
      } else {
        mesh(new T.BoxGeometry(3, 0.2, 2.4), 0x6e7668, 0, -1, 0);
        for (let i = 0; i < 3; i++) {
          mesh(new T.BoxGeometry(2.4, 0.16, 1.8), 0xd5cbbb, 0, i * 0.65 - 0.7, 0, 0, i * 0.45, 0);
          mesh(new T.BoxGeometry(0.13, 0.5, 1.8), 0xbd825f, -1.1, i * 0.65 - 0.4, 0, 0, i * 0.45, 0);
          mesh(new T.BoxGeometry(0.13, 0.5, 1.8), 0xbd825f, 1.1, i * 0.65 - 0.4, 0, 0, i * 0.45, 0);
        }
      }
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
      let idle = 0;
      const draw = (delta: number) => {
        const p = cinematicPose(state.current.progress / 100, reduced.matches);
        if (!state.current.paused && !reduced.matches) idle += delta * 0.14;
        root.rotation.y = p.rotation + idle;
        for (const item of parts) item.position.copy(item.base).addScaledVector(item.offset, p.explosion);
        renderer.render(scene, camera);
        renderer.domElement.dataset["progress"] = String(p.progress);
      };
      const resize = () => { const w = el.clientWidth; renderer.setSize(w, 330); camera.aspect = w / 330; camera.updateProjectionMatrix(); draw(0); };
      const observer = new ResizeObserver(resize); observer.observe(el); resize();
      const stop = animateDecoration(el, (delta) => draw(delta));
      redraw.current = () => draw(0);
      reduced.addEventListener("change", redraw.current);
      setStatus("Cena 3D pronta");
      cleanup = () => { stop(); observer.disconnect(); reduced.removeEventListener("change", redraw.current); redraw.current = () => {}; scene.traverse((o) => { if (o instanceof T.Mesh) { o.geometry.dispose(); const mats = Array.isArray(o.material) ? o.material : [o.material]; mats.forEach((m) => m.dispose()); } }); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); };
    }).catch(() => { if (!disposed) setStatus("Não foi possível abrir o 3D neste aparelho. A receita de estudo continua disponível."); });
    return () => { disposed = true; cleanup(); };
  }, [kind]);
  return <div><div ref={host} className="h-[330px] overflow-hidden rounded-xl border border-border" /><p role="status" className="mt-1 text-[11px] text-muted-foreground">{status}</p></div>;
}
