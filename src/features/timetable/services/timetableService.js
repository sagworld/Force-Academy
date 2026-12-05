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
export const getTimetables = timetableService.getAll;
export const getTimetableById = timetableService.getById;
export const createTimetable = timetableService.create;
export const updateTimetable = timetableService.update;
export const deleteTimetable = timetableService.remove;
