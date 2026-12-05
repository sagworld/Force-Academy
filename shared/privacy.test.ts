import { describe, expect, it } from "vitest";
import { createRecordMapper } from "../apps/web/src/shared/utils/createRecordMapper.js";
import { removePlaintextPasswordFields } from "../apps/web/src/shared/storage/privacy.js";

describe("client credential cleanup", () => {
  it("removes nested plaintext credentials without removing password-change state", () => {
    const data = {
      accounts: { adminPassword: "old-secret" },
      students: [{ name: "Cadet", password: "student-secret", mustChangePassword: true }],
      trainers: [{ password_hash: "not-for-client-storage" }],
    };

    expect(removePlaintextPasswordFields(data)).toEqual({
      accounts: {},
      students: [{ name: "Cadet", mustChangePassword: true }],
      trainers: [{}],
    });
  });

  it("sanitizes mapper outputs without mutating their inputs", () => {
    const record = { id: "student-1", password: "plaintext" };
    const mapped = createRecordMapper().toStored(record);

    expect(mapped).toEqual({ id: "student-1" });
    expect(record.password).toBe("plaintext");
  });
});
