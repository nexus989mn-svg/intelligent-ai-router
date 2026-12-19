import { describe, expect, it } from "vitest";
import { CustomerSchema } from "./validation";

describe("executor customer input", () => {
  it("persists only supported customer fields", () => {
    expect(CustomerSchema.parse({ name: "Cliente", phone: "11999999999", private_notes: "não guardar" })).toEqual({
      name: "Cliente",
      phone: "11999999999",
    });
  });
});
