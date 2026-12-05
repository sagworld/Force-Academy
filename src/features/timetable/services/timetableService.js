import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { findStudentForUser } from "../../../shared/utils/identity.js";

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

export const timetableService = createCollectionService("timetable", selectTimetablesForUser);
export function getTimetablesForUser(user) {
  return timetableService.getForUserSync(user);
}
export const getTimetables = timetableService.getAll;
export const getTimetableById = timetableService.getById;
export const createTimetable = timetableService.create;
export const updateTimetable = timetableService.update;
export const deleteTimetable = timetableService.remove;
