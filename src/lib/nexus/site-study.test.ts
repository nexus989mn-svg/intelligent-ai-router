import { afterEach, describe, expect, it, vi } from "vitest";
import { detectLibs, pageAssets, publicUrl, sourcesFromMap, unminify } from "./site-study";
import { fetchSite } from "./site-study.server";

describe("V38 estudar site pelo link", () => {
  it("só aceita endereço público", () => {
    expect(publicUrl("https://exemplo.com.br/x")?.hostname).toBe("exemplo.com.br");
    for (const bad of ["http://localhost:3000", "http://127.0.0.1", "http://192.168.0.10", "http://10.0.0.1", "http://169.254.169.254/latest", "file:///etc/passwd", "https://user:pw@site.com", "http://intranet"])
      expect(publicUrl(bad)).toBeNull();
  });
  it("acha CSS, JS e blocos da página", () => {
    const html = `<html><head><link rel="stylesheet" href="/assets/app.css"><script type="module" src="/assets/app.js"></script>
      <script type="application/ld+json">{"a":1}</script><style>.a{transition:opacity .3s}</style></head>
      <body><script>gsap.to(".x",{y:10})</script><script src="http://127.0.0.1/evil.js"></script></body></html>`;
    const a = pageAssets(html, new URL("https://site.com/pagina"));
    expect(a.css).toEqual(["https://site.com/assets/app.css"]);
    expect(a.js).toEqual(["https://site.com/assets/app.js"]);
    expect(a.inlineCss[0]).toContain("transition");
    expect(a.inlineJs).toEqual(['gsap.to(".x",{y:10})']);
  });
  it("abre código minificado em linhas e lê o source map sem node_modules", () => {
    expect(unminify("a();b();" + "x".repeat(600)).split("\n").length).toBeGreaterThan(1);
    const src = sourcesFromMap({ sources: ["webpack:///./src/Hero.tsx", "webpack:///./node_modules/react/index.js"], sourcesContent: ["export const Hero = 1", "lib"] });
    expect(src).toEqual([{ path: "src/Hero.tsx", content: "export const Hero = 1" }]);
    expect(detectLibs("gsap.registerPlugin(ScrollTrigger); new Lenis()")).toEqual(expect.arrayContaining(["GSAP", "ScrollTrigger", "Lenis"]));
  });
});

describe("fetchSite", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("baixa página, CSS, JS e o código original do source map", async () => {
    const pages: Record<string, string> = {
      "https://site.com/": `<link rel="stylesheet" href="/a.css"><script src="/a.js"></script>`,
      "https://site.com/a.css": ".hero{animation:sobe 1s}",
      "https://site.com/a.js": "gsap.to(1);ScrollTrigger.create({});\n//# sourceMappingURL=a.js.map",
      "https://site.com/a.js.map": JSON.stringify({ sources: ["src/Cena.tsx"], sourcesContent: ["export function Cena(){ return gsap.timeline() }"] }),
    };
    vi.stubGlobal("fetch", async (u: string) => {
      const body = pages[u];
      return { ok: body !== undefined, url: u, headers: new Headers(), text: async () => body ?? "" } as any;
    });
    const r = await fetchSite("https://site.com/");
    expect(r.files.map((f) => f.path)).toEqual(expect.arrayContaining(["index.html", "a.css", "a.js", "src/Cena.tsx"]));
    expect(r.originals).toBe(1);
    expect(r.libs).toEqual(expect.arrayContaining(["GSAP", "ScrollTrigger"]));
  });
  it("recusa link interno", async () => {
    await expect(fetchSite("http://localhost:8080")).rejects.toThrow(/Link inválido/);
  });
});
