import { describe, expect, it } from "vitest";
import { bestModel, jaccard, mergeLessons, parsePlan } from "./build.server";
// @ts-expect-error módulo .mjs do runner, sem tipos
import { filesInLog, parseFiles, safePath } from "../../../tools/nexus-build/build.mjs";

describe("V21: Criar projeto", () => {
  it("lê os arquivos da resposta da IA e bloqueia caminhos perigosos", () => {
    const text = "=== FILE: src/App.tsx ===\nexport default 1\n=== END ===\n=== FILE: ../../etc/passwd ===\nx\n=== END ===\n=== FILE: .env ===\nK=1\n=== END ===";
    expect(parseFiles(text)).toEqual([{ path: "src/App.tsx", content: "export default 1" }]);
    expect(parseFiles("```tsx src/pages/Agenda.tsx\nconst a = 1\n```")).toEqual([{ path: "src/pages/Agenda.tsx", content: "const a = 1\n" }]);
    expect(safePath("/abs.ts")).toBe("abs.ts"); // fica dentro do projeto
    for (const bad of ["a/../../b", "node_modules/x.js", ".git/config", "package-lock.json"]) expect(safePath(bad)).toBeNull();
    expect(safePath("./src/a.ts")).toBe("src/a.ts");
  });

  it("acha no log os arquivos com erro", () => {
    expect(filesInLog("src/App.tsx(3,9): error TS2322", ["src/App.tsx", "src/main.tsx"])).toEqual(["src/App.tsx"]);
  });

  it("plano da IA vira formato fixo; sem etapas é recusado", () => {
    const p = parsePlan('aqui: {"name":"Barbearia X","summary":"s","pages":["Hero"],"steps":[{"title":"Hero","detail":"faz"}],"out_of_scope":["loja"]}');
    expect(p).toMatchObject({ name: "Barbearia X", pages: ["Hero"], outOfScope: ["loja"], steps: [{ title: "Hero", detail: "faz" }] });
    expect(parsePlan('{"name":"x","steps":[]}')).toBeNull();
    expect(parsePlan("nada")).toBeNull();
  });

  it("projeto aprovado parecido vira ponto de partida; diferente não", () => {
    const approved = [
      { id: "a", prompt: "Barbearia", meta: { brief: "landing cinematográfica para barbearia com corte barba e whatsapp", plan: { name: "Barbearia" } } },
      { id: "b", prompt: "Dentista", meta: { brief: "clínica odontológica implantes clareamento", plan: { name: "Dentista" } } },
    ];
    expect(bestModel("landing para barbearia: corte, barba, whatsapp", null, approved)?.id).toBe("a");
    expect(bestModel("loja de roupas femininas", null, approved)).toBeNull();
    expect(bestModel("x", [1, 0], [{ id: "c", prompt: "", meta: { emb: [0.9, 0.1] } }])?.id).toBe("c");
    expect(jaccard("", "a")).toBe(0);
  });

  it("lições sem repetição", () => {
    expect(mergeLessons([["Use alt nas imagens", "curta"], ["use alt nas imagens!", "Não desligue RLS"]])).toEqual(["Use alt nas imagens", "Não desligue RLS"]);
  });
});
