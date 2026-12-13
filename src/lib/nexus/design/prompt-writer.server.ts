// Skill "redator de prompt de imagem": a IA principal da Nexus (gratuita) traduz o assunto
// da página para UMA cena curta em inglês. O resto do prompt vem do playbook do nicho.
// Se a IA falhar, usa a cena pronta do playbook — nunca trava o pedido.
import type { DesignSpec } from "./brief";
import type { ArtDirection } from "./director.server";
import { buildImagePrompt, playbookFor } from "./skills";
import { catalogPageItems } from "./catalog-layout";

async function designerSkillNotes(admin: any): Promise<string> {
  try {
    const { data } = await admin
      .from("nexus_skills")
      .select("name, instructions")
      .eq("enabled", true)
      .contains("applies_to", ["designer"])
      .limit(3);
    return (data ?? [])
      .map((s: any) => `${s.name}: ${String(s.instructions).slice(0, 600)}`)
      .join("\n");
  } catch {
    return "";
  }
}

export async function writeImagePrompt(
  admin: any,
  spec: DesignSpec,
  direction: ArtDirection,
  page: { page: number; label: string },
): Promise<string> {
  const pb = playbookFor(spec.niche, spec.notes ?? "");
  const focusItems =
    spec.kind === "catalog" || spec.kind === "menu"
      ? catalogPageItems(spec, page.page)
      : spec.items.filter((_, i) => i % Math.max(1, spec.pages) === page.page - 1);
  const focus = [focusItems.slice(0, 3).join("; "), spec.notes?.slice(0, 200)]
    .filter(Boolean)
    .join(" | ");
  let subject = "";
  try {
    const { runGateway } = await import("../gateway");
    const notes = await designerSkillNotes(admin);
    const r = await runGateway(admin, {
      messages: [
        {
          role: "system",
          content:
            "You write ONE short English scene description (max 22 words) for a free AI image generator. Describe only what is visible: subject, setting, action. No text, no brand names, no prices, no quotes, no preamble.",
        },
        {
          role: "user",
          content: [
            `Business niche: ${spec.niche}. Piece: ${spec.kind}. Page ${page.page} of ${spec.pages}.`,
            focus ? `What this page is about (Portuguese): ${focus}` : "",
            `Art concept: ${direction.concept?.slice(0, 200) ?? ""}`,
            `Good scene ideas for this niche: ${pb.scenes.join(" | ")}`,
            notes ? `House rules:\n${notes}` : "",
          ]
            .filter(Boolean)
            .join("\n"),
        },
      ],
      max_tokens: 80,
      temperature: 0.5,
    });
    if (r.ok)
      subject = r.text
        .replace(/["\n]/g, " ")
        .replace(/^(scene|prompt)\s*:\s*/i, "")
        .trim()
        .split(/\s+/)
        .slice(0, 26)
        .join(" ");
  } catch {
    /* usa o playbook */
  }
  return buildImagePrompt(spec, page.page, { subject, palette: direction.palette });
}
