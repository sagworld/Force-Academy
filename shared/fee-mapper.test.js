import { describe, expect, it } from "vitest";
import { feeMapper } from "../apps/web/src/features/fees/mappers/feeMapper.js";

describe("fee mapper", () => {
  it("maps rupee decimals to integer paise and back without rounding", () => {
    expect(feeMapper.rupeesToPaise("125.40")).toBe(12540);
    expect(feeMapper.paiseToRupees(12540)).toBe(125.4);
    expect(feeMapper.fromApi({
      amountPaise: 12540,
      receiptNo: "SCA-202612-0001",
      paidOn: "2026-12-06",
      balanceAfterPaise: 600,
      overpaidPaise: 0,
    })).toMatchObject({
      amount: 125.4,
      receiptNumber: "SCA-202612-0001",
      date: "2026-12-06",
      balanceAfter: 6,
      overpaidAmount: 0,
    });
  });

  it("rejects invalid precision and non-positive payment amounts", () => {
    expect(() => feeMapper.rupeesToPaise("1.234")).toThrow();
    expect(() => feeMapper.rupeesToPaise("-1")).toThrow();
    expect(() => feeMapper.rupeesToPaise("0")).toThrow();
    expect(feeMapper.planToApi("0")).toEqual({ totalPaise: 0 });
  });
});
