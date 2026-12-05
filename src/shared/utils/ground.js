export function newGroundRowId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyGroundForm() {
  return {
    runs: [
      { id: "run-100m", distanceMeters: "100", timeSeconds: "" },
      { id: "run-1600m", distanceMeters: "1600", timeSeconds: "" },
    ],
    shotPutThrows: [{ id: "throw-1", distanceMeters: "" }],
    otherActivities: [],
    notes: "",
  };
}

export function normalizeGroundEntry(entry) {
  const runs = Array.isArray(entry.runs)
    ? entry.runs.map((run, index) => ({
      id: run.id || `run-${entry.id}-${index}`,
      distanceMeters: run.distanceMeters == null ? "" : String(run.distanceMeters),
      timeSeconds: run.timeSeconds == null ? "" : String(run.timeSeconds),
    }))
    : [];
  if (!Array.isArray(entry.runs) && Number.isFinite(Number(entry.runningMinutes))) {
    runs.push({
      id: `legacy-run-${entry.id}`,
      distanceMeters: "",
      timeSeconds: String(Number(entry.runningMinutes) * 60),
    });
  }
  for (const defaultRun of createEmptyGroundForm().runs) {
    if (!runs.some((run) => Number(run.distanceMeters) === Number(defaultRun.distanceMeters))) runs.push(defaultRun);
  }

  const shotPutThrows = Array.isArray(entry.shotPutThrows)
    ? entry.shotPutThrows.map((attempt, index) => ({
      id: attempt.id || `throw-${entry.id}-${index}`,
      distanceMeters: attempt.distanceMeters == null ? "" : String(attempt.distanceMeters),
    }))
    : Number.isFinite(Number(entry.shotPutMeters))
      ? [{ id: `legacy-throw-${entry.id}`, distanceMeters: String(entry.shotPutMeters) }]
      : [];
  if (shotPutThrows.length === 0) shotPutThrows.push({ id: `throw-${entry.id}-empty`, distanceMeters: "" });

  return {
    runs,
    shotPutThrows,
    otherActivities: Array.isArray(entry.otherActivities)
      ? entry.otherActivities.map((activity, index) => ({
        id: activity.id || `activity-${entry.id}-${index}`,
        name: activity.name || "",
        details: activity.details || "",
      }))
      : [],
    notes: entry.notes || "",
  };
}
