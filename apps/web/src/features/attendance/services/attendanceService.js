import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { apiClient } from "../../../services/apiClient.js";
import { attendanceMapper } from "../mappers/attendanceMapper.js";

export const USE_MOCK = false;

function queryString(values = {}) {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  });
  const query = params.toString();
  return query ? `?${query}` : "";
}

export async function getAttendanceForUser(user) {
  return (await attendanceService.list({ user, page: 1, pageSize: 100 })).data;
}

export async function getAttendanceRoster(batchId, date, options = {}) {
  const sessionType = options.sessionType || "academy";
  const params = {
    sessionType,
    date,
    ...(sessionType === "academy" && batchId ? { batchId } : {}),
    ...(sessionType === "academy" && options.courseId ? { courseId: options.courseId } : {}),
  };
  const response = await apiClient.get(
    `attendance/roster${queryString(params)}`,
  );
  if (!Array.isArray(response?.data)) {
    throw new Error("The attendance roster response must contain a data array.");
  }
  return response.data.map(attendanceMapper.fromRoster);
}

export async function getAttendanceSummary(filters = {}) {
  const response = await apiClient.get(`attendance/summary${queryString(filters)}`);
  return response?.data ?? response;
}

export async function saveAttendanceRecords(date, batchId, records, options = {}) {
  const sessionType = options.sessionType || "academy";
  return apiClient.post("attendance/batch-save", {
    date,
    sessionType,
    ...(sessionType === "academy" ? { batchId } : { batchId: null }),
    records: records.map(({ studentId, status }) => ({ studentId, status })),
  });
}

export async function getAttendanceList(options = {}) {
  const response = await apiClient.get(`attendance${queryString(options)}`);
  if (!Array.isArray(response?.data)) {
    throw new Error("The attendance response must contain a data array.");
  }
  return response.data.map(attendanceMapper.fromApi);
}

export async function getAttendanceForStudent(studentId, options = {}) {
  return getAttendanceList({ ...options, studentId });
}

export const attendanceService = createCollectionService("attendance", null, {
  mapper: attendanceMapper,
  useMock: USE_MOCK,
  endpoint: "attendance",
});

export async function getAttendance(user) {
  return attendanceService.getAll(user);
}
export async function getAttendanceById(id, options) {
  return attendanceService.getById(id, options);
}
export async function updateAttendance(id, record) {
  return attendanceService.update(id, record);
}
export async function deleteAttendance(id) {
  return attendanceService.remove(id);
}
