import { createCollectionService } from "../../../shared/storage/collectionStore.js";

export const attendanceService = createCollectionService("attendance");
export const getAttendance = attendanceService.getAll;
export const getAttendanceById = attendanceService.getById;
export const createAttendance = attendanceService.create;
export const updateAttendance = attendanceService.update;
export const deleteAttendance = attendanceService.remove;
