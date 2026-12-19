import { describe, expect, it } from "vitest";
import { bearerCredentialOk } from "./http-auth";

describe("integration authentication", () => {
  it("fails closed when the shared secret is not configured", () => {
    const headers = new Headers({ authorization: "Bearer anything" });
    expect(bearerCredentialOk(headers, undefined)).toBe(false);
    expect(bearerCredentialOk(headers, "")).toBe(false);
  });

  it("accepts only the configured bearer or explicitly enabled API-key credential", () => {
    expect(bearerCredentialOk(new Headers({ authorization: "Bearer secret" }), "secret")).toBe(true);
    expect(bearerCredentialOk(new Headers({ authorization: "Bearer wrong" }), "secret")).toBe(false);
    expect(bearerCredentialOk(new Headers({ "x-api-key": "secret" }), "secret")).toBe(false);
    expect(bearerCredentialOk(new Headers({ "x-api-key": "secret" }), "secret", true)).toBe(true);
  });
});
