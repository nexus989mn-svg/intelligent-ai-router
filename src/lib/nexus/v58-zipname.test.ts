import { it, expect } from "vitest";
import { zipFileName, namedZipUrl } from "@/lib/nexus/project-zip";
it("nome do zip", () => {
  expect(zipFileName("Traço & Papel", "2026-12-23T13:31:00Z")).toBe("Traço e Papel 2026-12-23 10h31.zip");
  expect(namedZipUrl("https://x.supabase.co/storage/v1/object/sign/nexus-media/builds/abc.zip?token=t", "Traço & Papel", null)).toContain("download=Tra%C3%A7o%20e%20Papel.zip");
});
