export interface GroundRun {
  distanceMeters: number;
  timeSeconds: number;
}

export interface GroundShotPut {
  distanceMeters: number;
}

export interface GroundAnalysisTargets {
  run100mMaxSeconds?: number | null;
  run1600mMaxSeconds?: number | null;
  shotPutMinMeters?: number | null;
}

export interface GroundPeerBaselines {
  runs?: Record<string, number>;
  shotPut?: number | null;
}

export interface RunAnalysis {
  distanceMeters: number;
  average: number;
  best: number;
  worst: number;
  baseline: number | null;
  baselineType: "target" | "peer" | null;
  below: boolean;
  label: "Below standard" | "Below average" | "On track";
}

export interface ShotPutAnalysis {
  average: number;
  best: number;
  worst: number;
  baseline: number | null;
  baselineType: "target" | "peer" | null;
  below: boolean;
  label: "Below standard" | "Below average" | "On track";
}

export interface GroundAnalysis {
  runs: RunAnalysis[];
  shotPut: ShotPutAnalysis | null;
  label: "Below standard" | "Below average" | "On track" | "No submission";
}

function positive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function classify(
  below: boolean,
  baselineType: "target" | "peer" | null,
): RunAnalysis["label"] {
  if (!below || baselineType === null) return "On track";
  return baselineType === "target" ? "Below standard" : "Below average";
}

export function analyzeGroundLog(
  log: { runs?: GroundRun[]; shotPut?: GroundShotPut[] },
  targets: GroundAnalysisTargets = {},
  peers: GroundPeerBaselines = {},
): GroundAnalysis {
  const groupedRuns = new Map<number, number[]>();
  for (const run of log.runs ?? []) {
    if (!positive(run.distanceMeters) || !positive(run.timeSeconds)) continue;
    const times = groupedRuns.get(run.distanceMeters) ?? [];
    times.push(run.timeSeconds);
    groupedRuns.set(run.distanceMeters, times);
  }

  const runs: RunAnalysis[] = [...groupedRuns.entries()]
    .sort(([left], [right]) => left - right)
    .map(([distanceMeters, times]) => {
      const target = distanceMeters === 100
        ? targets.run100mMaxSeconds
        : distanceMeters === 1600 ? targets.run1600mMaxSeconds : null;
      const targetValue = positive(target) ? target : null;
      const peerValue = peers.runs?.[String(distanceMeters)];
      const baseline = targetValue ?? (positive(peerValue) ? peerValue : null);
      const baselineType = targetValue !== null ? "target" : baseline !== null ? "peer" : null;
      const average = times.reduce((sum, time) => sum + time, 0) / times.length;
      const below = baseline !== null && average > baseline;
      return {
        distanceMeters,
        average,
        best: Math.min(...times),
        worst: Math.max(...times),
        baseline,
        baselineType,
        below,
        label: classify(below, baselineType),
      };
    });

  const throws = (log.shotPut ?? [])
    .map((attempt) => attempt.distanceMeters)
    .filter(positive);
  let shotPut: ShotPutAnalysis | null = null;
  if (throws.length) {
    const targetValue = positive(targets.shotPutMinMeters) ? targets.shotPutMinMeters : null;
    const peerValue = peers.shotPut;
    const baseline = targetValue ?? (positive(peerValue) ? peerValue : null);
    const baselineType = targetValue !== null ? "target" : baseline !== null ? "peer" : null;
    const average = throws.reduce((sum, distance) => sum + distance, 0) / throws.length;
    const below = baseline !== null && average < baseline;
    shotPut = {
      average,
      best: Math.max(...throws),
      worst: Math.min(...throws),
      baseline,
      baselineType,
      below,
      label: classify(below, baselineType),
    };
  }

  if (!runs.length && !shotPut) {
    return { runs, shotPut, label: "No submission" };
  }
  const metrics = [...runs, ...(shotPut ? [shotPut] : [])];
  const label = metrics.some((metric) => metric.label === "Below standard")
    ? "Below standard"
    : metrics.some((metric) => metric.label === "Below average")
      ? "Below average"
      : "On track";
  return { runs, shotPut, label };
}
