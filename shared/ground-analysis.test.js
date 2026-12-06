import { describe, expect, it } from "vitest";
import { analyzeGroundLog } from "./ground-analysis.ts";

describe("ground analysis", () => {
  it("calculates averages, best, and worst values per run distance and shot put", () => {
    const result = analyzeGroundLog({
      runs: [
        { distanceMeters: 100, timeSeconds: 12 },
        { distanceMeters: 100, timeSeconds: 14 },
        { distanceMeters: 1600, timeSeconds: 300 },
      ],
      shotPut: [{ distanceMeters: 5 }, { distanceMeters: 7 }, { distanceMeters: 6 }],
    });
    expect(result.runs).toMatchObject([
      { distanceMeters: 100, average: 13, best: 12, worst: 14 },
      { distanceMeters: 1600, average: 300, best: 300, worst: 300 },
    ]);
    expect(result.shotPut).toMatchObject({ average: 6, best: 7, worst: 5 });
  });

  it("uses configured targets before peer baselines and labels misses", () => {
    const result = analyzeGroundLog(
      {
        runs: [{ distanceMeters: 100, timeSeconds: 13 }],
        shotPut: [{ distanceMeters: 4 }],
      },
      { run100mMaxSeconds: 12, shotPutMinMeters: 5 },
      { runs: { "100": 15 }, shotPut: 3 },
    );
    expect(result.label).toBe("Below standard");
    expect(result.runs[0]).toMatchObject({
      baseline: 12, baselineType: "target", label: "Below standard",
    });
    expect(result.shotPut).toMatchObject({
      baseline: 5, baselineType: "target", label: "Below standard",
    });
  });

  it("uses per-distance peer averages and distinguishes all assessment labels", () => {
    const belowAverage = analyzeGroundLog(
      { runs: [{ distanceMeters: 100, timeSeconds: 13 }] },
      {},
      { runs: { "100": 12 } },
    );
    const onTrack = analyzeGroundLog(
      { shotPut: [{ distanceMeters: 6 }] },
      {},
      { shotPut: 5 },
    );
    expect(belowAverage.label).toBe("Below average");
    expect(belowAverage.runs[0]?.baseline).toBe(12);
    expect(onTrack.label).toBe("On track");
  });

  it("ignores invalid and empty metrics and reports no submission", () => {
    expect(analyzeGroundLog({
      runs: [{ distanceMeters: 100, timeSeconds: 0 }],
      shotPut: [{ distanceMeters: -1 }],
    })).toEqual({ runs: [], shotPut: null, label: "No submission" });
    expect(analyzeGroundLog({})).toEqual({ runs: [], shotPut: null, label: "No submission" });
  });
});
