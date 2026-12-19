import { describe, expect, it } from "vitest";
import { assertFileKind, detectFileKind } from "./file-validation";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("binary upload validation", () => {
  it("recognizes real signatures instead of trusting MIME labels", () => {
    expect(detectFileKind(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("png");
    expect(detectFileKind(bytes("RIFF1234WAVE"))).toBe("wav");
    expect(detectFileKind(bytes("PK\x03\x04rest"))).toBe("zip");
  });

  it("accepts a structurally valid GLB and rejects forged or truncated content", () => {
    const glb = new Uint8Array(20);
    glb.set(bytes("glTF"));
    const view = new DataView(glb.buffer);
    view.setUint32(4, 2, true);
    view.setUint32(8, glb.length, true);
    view.setUint32(12, 0, true);
    expect(assertFileKind(glb, ["glb"])).toBe("glb");
    expect(() => assertFileKind(bytes("not a model"), ["glb"])).toThrow("invalid_file_content");
    expect(() => assertFileKind(bytes("PK\x03\x04rest"), ["png"])).toThrow("invalid_file_content");
  });
});
