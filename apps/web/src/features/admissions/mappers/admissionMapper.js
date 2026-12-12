function pick(record, fields) {
  return Object.fromEntries(fields
    .filter((field) => record[field] !== undefined)
    .map((field) => [field, record[field]]));
}

function toPaise(value) {
  if (value === null || value === undefined || value === "") return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("Course fee must be a non-negative number.");
  }
  return Math.round(amount * 100);
}

const UPDATE_FIELDS = [
  "name", "phone", "email", "parentPhone", "courseId", "batchId", "status", "appliedOn",
];
const CREATE_FIELDS = [
  ...UPDATE_FIELDS,
  "fatherName", "motherName", "dateOfBirth", "birthPlace", "birthMark", "gender", "maritalStatus",
  "spouseName", "address", "aadhaarNumber", "casteCategory", "caste", "education", "educationStream",
  "heightCm", "weightKg",
  "photoFileId", "termsAccepted",
];

function serializeApiPayload(record, fields) {
  const payload = pick(record, fields);
  if (record.courseFeePaise !== undefined || record.courseFee !== undefined) {
    payload.courseFeePaise = record.courseFee !== undefined
      ? toPaise(record.courseFee)
      : record.courseFeePaise;
  }
  if (payload.email === "") payload.email = null;
  if (payload.parentPhone === "") payload.parentPhone = null;
  if (payload.courseId === "") payload.courseId = null;
  if (payload.batchId === "") payload.batchId = null;
  return payload;
}

export const admissionMapper = {
  fromApi(record) {
    return {
      ...record,
      course: record.courseName || "",
      batch: record.batchName || "",
      courseFee: record.courseFeePaise == null ? null : record.courseFeePaise / 100,
      date: record.appliedOn,
    };
  },
  fromStored(record) {
    return { ...record };
  },
  toApi(record) {
    return serializeApiPayload(record, CREATE_FIELDS);
  },
  toUpdateApi(record) {
    return serializeApiPayload(record, UPDATE_FIELDS);
  },
  toStored(record) {
    return { ...record };
  },
};
