import { createRecordMapper } from "../../../shared/utils/createRecordMapper.js";

const recordMapper = createRecordMapper();

export const attendanceMapper = {
  ...recordMapper,
  fromApi(record) {
    return {
      ...recordMapper.fromApi(record),
      name: record.studentName ?? record.name ?? "",
      batch: record.batchName ?? record.batch ?? "",
    };
  },
  fromRoster(record) {
    return {
      ...record,
      id: record.studentId,
      name: record.name ?? "",
      attendanceStatus: record.attendanceStatus ?? null,
    };
  },
  toApi(record) {
    return {
      ...recordMapper.toApi(record),
      ...(record.status !== undefined ? { status: record.status } : {}),
    };
  },
};
