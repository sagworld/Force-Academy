import { readData, updateStoredData } from "../../../shared/storage/index.js";

export async function getGroundLogs() {
  return readData().groundLogs || [];
}

export async function saveGroundLog(entry) {
  updateStoredData((data) => ({
    ...data,
    groundLogs: [
      entry,
      ...(data.groundLogs || []).filter((item) => item.studentId !== entry.studentId || item.date !== entry.date),
    ],
  }));
  return entry;
}

export async function getGroundTargets() {
  return readData().groundTargets || {};
}

export async function saveGroundTargets(targets) {
  updateStoredData((data) => ({ ...data, groundTargets: targets }));
  return targets;
}
