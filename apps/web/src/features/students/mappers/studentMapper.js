import { getFileContentUrl } from "../../../services/fileService.js";

function pick(record, fields) {
  return Object.fromEntries(fields
    .filter((field) => record[field] !== undefined)
    .map((field) => [field, record[field]]));
}

function withoutAttendanceDisplay(record) {
  const values = { ...record };
  delete values.attendance;
  return values;
}

export const studentMapper = {
  fromApi(record) {
    const values = withoutAttendanceDisplay(record);
    return {
      ...values,
      course: values.courseName,
      batch: values.batchName,
      photoUrl: values.photoFileId ? getFileContentUrl(values.photoFileId) : "",
    };
  },
  fromStored(record) {
    return withoutAttendanceDisplay(record);
  },
  toApi(record) {
    const payload = pick(record, [
      "name", "email", "phone", "parentPhone", "courseId", "batchId", "status", "joinedOn",
    ]);
    if (Object.prototype.hasOwnProperty.call(record, "photoFileId")) {
      payload.photoFileId = record.photoFileId;
    }
    if (payload.email === "") payload.email = null;
    if (payload.courseId === "") payload.courseId = null;
    if (payload.batchId === "") payload.batchId = null;
    return payload;
  },
  toStored(record) {
    return withoutAttendanceDisplay(record);
  },
};
