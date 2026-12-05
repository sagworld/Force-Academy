import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { findStudentForUser } from "../../../shared/utils/identity.js";
import { timetableMapper } from "../mappers/timetableMapper.js";

function selectTimetablesForUser(user, data) {
  const records = Array.isArray(data.timetable) ? data.timetable : [];
  if (user?.role === "admin") return records;
  if (user?.role === "teacher") {
    const batchNames = new Set((data.batches || [])
      .filter((batch) => batch.trainer === user.name)
      .map((batch) => batch.name));
    return records.filter((record) => batchNames.has(record.batch));
  }
  if (user?.role !== "student") return [];
  const student = findStudentForUser(data.students || [], user);
  return records.filter((record) => record.status !== "Cancelled" && record.batch === student?.batch);
}

export const USE_MOCK = true;
export const timetableService = createCollectionService("timetable", selectTimetablesForUser, {
  mapper: timetableMapper,
  useMock: USE_MOCK,
  endpoint: "timetable",
});
export async function getTimetablesForUser(user) {
  return timetableService.getForUser(user);
}
export async function getTimetables(user) {
  return timetableService.getAll(user);
}
export async function getTimetableById(id, options) {
  return timetableService.getById(id, options);
}
export async function createTimetable(record) {
  return timetableService.create(record);
}
export async function updateTimetable(id, record) {
  return timetableService.update(id, record);
}
export async function deleteTimetable(id) {
  return timetableService.remove(id);
}
