import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { updateStoredData } from "../../../shared/storage/index.js";
import { apiClient } from "../../../services/apiClient.js";
import { findStudentForUser } from "../../../shared/utils/identity.js";
import { attendanceDateKey } from "../../../shared/utils/date.js";
import { attendanceMapper } from "../mappers/attendanceMapper.js";
import { mockDelay } from "../../../shared/utils/mockDelay.js";

export const USE_MOCK = true;

function selectAttendanceForUser(user, data) {
  const records = Array.isArray(data.attendance) ? data.attendance : [];
  if (user?.role === "admin") return records;
  if (user?.role === "teacher") {
    const batchNames = new Set((data.batches || [])
      .filter((batch) => batch.trainer === user.name)
      .map((batch) => batch.name));
    return records.filter((record) => batchNames.has(record.batch));
  }
  const student = findStudentForUser(data.students || [], user);
  return records.filter((record) => student
    ? record.studentId ? record.studentId === student.id : record.name === student.name
    : record.name === user?.name);
}

export async function getAttendanceForUser(user) {
  return attendanceService.getForUser(user);
}

export async function saveAttendanceRecords(date, markedRecords, scopedStudentIds) {
  if (!USE_MOCK) {
    return apiClient.post("attendance/records", { date, markedRecords, scopedStudentIds });
  }
  await mockDelay();
  const savedRecords = markedRecords.map(attendanceMapper.toStored);
  updateStoredData((data) => ({
    ...data,
    attendance: [
      ...(data.attendance || []).filter((record) =>
        attendanceDateKey(record.date) !== date || !scopedStudentIds.includes(record.studentId)
      ),
      ...savedRecords,
    ],
  }));
  return savedRecords.map(attendanceMapper.fromStored);
}

export const attendanceService = createCollectionService("attendance", selectAttendanceForUser, {
  mapper: attendanceMapper,
  useMock: USE_MOCK,
  endpoint: "attendance",
});
export const getAttendance = attendanceService.getAll;
export const getAttendanceById = attendanceService.getById;
export const createAttendance = attendanceService.create;
export const updateAttendance = attendanceService.update;
export const deleteAttendance = attendanceService.remove;
