import { createCollectionService } from "../../../shared/storage/collectionStore.js";

export const timetableService = createCollectionService("timetable");
export const getTimetables = timetableService.getAll;
export const getTimetableById = timetableService.getById;
export const createTimetable = timetableService.create;
export const updateTimetable = timetableService.update;
export const deleteTimetable = timetableService.remove;
