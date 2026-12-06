import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { timetableMapper } from "../mappers/timetableMapper.js";

export const USE_MOCK = false;
export const timetableService = createCollectionService("timetable", null, {
  mapper: timetableMapper,
  useMock: USE_MOCK,
  endpoint: "timetable",
});
export async function getTimetablesForUser(user) {
  return (await timetableService.list({ page: 1, pageSize: 100, user })).data;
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
export async function updateTimetable(id, record, options) {
  return timetableService.update(id, record, options);
}
export async function deleteTimetable(id) {
  return timetableService.remove(id);
}
