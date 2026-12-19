import { describe, expect, it, vi } from "vitest";
import { freshVoiceSampleUrl, voiceStoragePath, VOICE_SAMPLE_TTL_SECONDS } from "./voice-sample.server";

describe("private voice samples", () => {
  it("recovers the object path from stored and legacy signed references", () => {
    expect(voiceStoragePath("storage://nexus-media/voices/a.wav")).toBe("voices/a.wav");
    expect(voiceStoragePath("https://example.test/storage/v1/object/sign/nexus-media/voices/a%20b.wav?token=x")).toBe("voices/a b.wav");
    expect(voiceStoragePath("https://cdn.example.test/sample.wav")).toBeNull();
  });

  it("renews a stored sample for five minutes", async () => {
    const createSignedUrl = vi.fn(async () => ({ data: { signedUrl: "https://signed.test/voice" }, error: null }));
    const admin = { storage: { from: () => ({ createSignedUrl }) } };
    await expect(freshVoiceSampleUrl(admin, "storage://nexus-media/voices/a.wav")).resolves.toBe("https://signed.test/voice");
    expect(createSignedUrl).toHaveBeenCalledWith("voices/a.wav", VOICE_SAMPLE_TTL_SECONDS);
  });
});
