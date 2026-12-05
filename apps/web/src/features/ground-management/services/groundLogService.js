import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import {
  getDataSnapshot, readData, subscribeToData, updateStoredData,
} from "../../../shared/storage/index.js";
import { apiClient } from "../../../services/apiClient.js";
import { findStudentForUser, recordBelongsToStudent } from "../../../shared/utils/identity.js";
import { groundMapper } from "../mappers/groundMapper.js";
import { mockDelay } from "../../../shared/utils/mockDelay.js";

export const USE_MOCK = true;

function selectGroundLogsForUser(user, data) {
  const entries = (data.groundLogs || []).map(groundMapper.fromStored);
  if (user?.role === "admin") return entries;
  if (user?.role === "teacher") {
    const batchNames = new Set((data.batches || [])
      .filter((batch) => batch.trainer === user.name)
      .map((batch) => batch.name));
    return entries.filter((entry) => batchNames.has(entry.batch));
  }
  if (user?.role !== "student") return [];
  const student = findStudentForUser(data.students || [], user);
  if (!student) {
    const username = String(user?.name || "").trim().toLowerCase();
    return entries.filter((entry) =>
      String(entry.name || "").trim().toLowerCase() === username);
  }
  return entries.filter((entry) => recordBelongsToStudent(entry, student));
}

const groundLogCollection = createCollectionService("groundLogs", selectGroundLogsForUser, {
  mapper: groundMapper,
  useMock: USE_MOCK,
  endpoint: "ground-management/logs",
});

export async function getGroundLogs(user) {
  return groundLogCollection.getAll(user);
}

export async function getGroundLogsForUser(user) {
  return groundLogCollection.getForUser(user);
}

export async function saveGroundLog(entry) {
  if (!USE_MOCK) return apiClient.post("ground-management/logs", entry);
  await mockDelay();
  const storedEntry = groundMapper.toStored(entry);
  updateStoredData((data) => ({
    ...data,
    groundLogs: [
      storedEntry,
      ...(data.groundLogs || []).filter((item) => item.studentId !== storedEntry.studentId || item.date !== storedEntry.date),
    ],
  }));
  return groundMapper.fromStored(storedEntry);
}

export async function getGroundTargets(user) {
  return getGroundTargetsForUser(user);
}

export async function getGroundTargetsForUser(user) {
  if (!["admin", "teacher", "student"].includes(user?.role)) return {};
  if (!USE_MOCK) return apiClient.get("ground-management/targets");
  await mockDelay();
  return readData().groundTargets || {};
}

export async function saveGroundTargets(targets) {
  if (!USE_MOCK) return apiClient.put("ground-management/targets", targets);
  await mockDelay();
  updateStoredData((data) => ({ ...data, groundTargets: targets }));
  return targets;
}

export const groundLogService = {
  ...groundLogCollection,
  getGroundLogs,
  getGroundLogsForUser,
  getGroundTargets,
  getGroundTargetsForUser,
  saveGroundLog,
  saveGroundTargets,
  subscribe: subscribeToData,
  getSnapshot: getDataSnapshot,
};
