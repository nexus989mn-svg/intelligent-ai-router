import { describe, expect, it } from "vitest";
import { mimeOf, placePreviewErrorBelow, previewFile, shouldFallbackToIndex } from "./preview";

describe("preview diagnostic placement", () => {
  it("keeps legacy error panels in document flow below the generated page", () => {
    const html = '<script> b.style.cssText="position:fixed;inset:auto 8px 8px;z-index:2147483647;background:#2b0b0b"; </script>';
    const result = placePreviewErrorBelow(html);
    expect(result).toContain('position:relative;display:block;box-sizing:border-box;margin:12px auto 8px;');
    expect(result).toContain("background:#2b0b0b");
    expect(result).not.toContain("position:fixed");
  });
});

describe("preview SPA fallback", () => {
  it("maps extensionless routes to index.html", () => {
    expect(previewFile("dashboard")).toBe("index.html");
    expect(previewFile("account/settings")).toBe("index.html");
  });

  it("uses index.html MIME for SPA fallback instead of octet-stream", () => {
    const requested = previewFile("dashboard");
    expect(requested).toBe("index.html");
    expect(mimeOf(requested!)).toBe("text/html; charset=utf-8");
  });

  it("falls back only for extensionless paths", () => {
    expect(shouldFallbackToIndex("dashboard")).toBe(true);
    expect(shouldFallbackToIndex("assets/app.js")).toBe(false);
    expect(shouldFallbackToIndex("index.html")).toBe(false);
  });

  it("keeps asset MIME types intact", () => {
    expect(mimeOf("assets/app.js")).toBe("text/javascript; charset=utf-8");
    expect(mimeOf("assets/app.css")).toBe("text/css; charset=utf-8");
  });
});
