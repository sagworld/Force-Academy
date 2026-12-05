import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password.js";

describe("password hashing", () => {
  const pepper = "test-only-pepper";

  it("verifies a password against its generated hash", async () => {
    const stored = await hashPassword("correct horse battery staple", pepper);

    expect(stored).toMatch(/^pbkdf2\$100000\$[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=$/);
    await expect(verifyPassword("correct horse battery staple", stored, pepper)).resolves.toBe(true);
  });

  it("rejects a wrong password", async () => {
    const stored = await hashPassword("correct password", pepper);

    await expect(verifyPassword("wrong password", stored, pepper)).resolves.toBe(false);
  });

  it.each([
    "",
    "not-a-hash",
    "pbkdf2$99999$YWFhYWFhYWFhYWFhYWFhYQ==$YWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWE=",
    "pbkdf2$100000$invalid$invalid",
    "pbkdf2$100000$YWFhYWFhYWFhYWFhYWFhYQ==$YWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWE=",
  ])("returns false for malformed stored value %s", async (stored) => {
    await expect(verifyPassword("password", stored, pepper)).resolves.toBe(false);
  });
});
