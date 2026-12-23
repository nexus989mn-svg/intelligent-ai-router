import { describe, expect, it } from "vitest";
import { markLogo, mergeAssets } from "./build-chat.server";
import { shrinkTarget } from "./image-shrink";

const a = (n: string, extra: any = {}) => ({ name: n, path: `builds/assets/00000000-0000-0000-0000-000000000001/${n}`, mode: "site" as const, ...extra });

describe("V45: fotos e logo", () => {
  it("'essa é a logo' com UMA imagem marca a logo; com várias não chuta", () => {
    expect(markLogo("essa é a logo da confeitaria", [a("file_0001.png")])[0]!.logo).toBe(true);
    expect(markLogo("segue as fotos", [a("file_0001.png")])[0]!.logo).toBeUndefined();
    expect(markLogo("logo e fotos", [a("1.png"), a("2.png")]).some((x) => x.logo)).toBe(false);
  });

  it("junta as fotos da conversa sem repetir e sem perder a marcação de logo", () => {
    const out = mergeAssets([a("1.png"), a("logo.png", { logo: true })], [a("1.png"), a("2.png")], [a("logo.png")]);
    expect(out.map((x) => x.name)).toEqual(["1.png", "logo.png", "2.png"]);
    expect(out.find((x) => x.name === "logo.png")!.logo).toBe(true);
    expect(mergeAssets(Array.from({ length: 30 }, (_, i) => a(`${i}.png`))).length).toBe(24);
  });

  it("foto do celular é reduzida para no máximo 1920px mantendo a proporção", () => {
    expect(shrinkTarget(4032, 3024)).toEqual({ width: 1920, height: 1440 });
    expect(shrinkTarget(1080, 1920)).toEqual({ width: 1080, height: 1920 });
    expect(shrinkTarget(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

import { promoteRefs } from "./build-chat.server";
describe("V47: fotos enviadas como referência", () => {
  it("'usa as imagens que mandei… 11 imagens e 1 logo' leva as referências para o site; pedido comum não", () => {
    const list = [{ name: "a.png", path: "p/a.png", mode: "site" as const }, { name: "logo.png", path: "p/logo.png", mode: "ref" as const }];
    expect(promoteRefs(list, "usa a porra das imagens que mandei pra usar no site são 11 imagens e 1 logo").every((x) => x.mode === "site")).toBe(true);
    expect(promoteRefs(list, "deixa mais escuro")[1]!.mode).toBe("ref");
  });
});
