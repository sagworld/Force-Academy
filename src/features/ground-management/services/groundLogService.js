import { readData, updateStoredData } from "../../../shared/storage/index.js";
import { findStudentForUser, recordBelongsToStudent } from "../../../shared/utils/identity.js";

export async function getGroundLogs() {
  return readData().groundLogs || [];
}

export function getGroundLogsForUser(user) {
  const data = readData();
  const entries = data.groundLogs || [];
  if (user?.role === "admin") return entries;
  if (user?.role === "teacher") {
    const batchNames = new Set((data.batches || [])
      .filter((batch) => batch.trainer === user.name)
      .map((batch) => batch.name));
    return entries.filter((entry) => batchNames.has(entry.batch));
  }
  const student = findStudentForUser(data.students || [], user);
  return entries.filter((entry) => recordBelongsToStudent(entry, student));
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

export function getGroundTargetsForUser(user) {
  return user ? readData().groundTargets || {} : {};
}

export async function saveGroundTargets(targets) {
  updateStoredData((data) => ({ ...data, groundTargets: targets }));
  return targets;
}
