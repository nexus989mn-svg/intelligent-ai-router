import { describe, expect, it } from "vitest";
import { mimeOf, previewFile, shouldFallbackToIndex } from "./preview";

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
