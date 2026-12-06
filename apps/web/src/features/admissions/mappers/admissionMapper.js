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
    const payload = pick(record, [
      "name", "phone", "email", "parentPhone", "courseId", "batchId", "status", "appliedOn",
    ]);
    if (record.courseFeePaise !== undefined || record.courseFee !== undefined) {
      payload.courseFeePaise = record.courseFee !== undefined
        ? toPaise(record.courseFee)
        : record.courseFeePaise;
    }
    if (payload.email === "") payload.email = null;
    if (payload.courseId === "") payload.courseId = null;
    if (payload.batchId === "") payload.batchId = null;
    return payload;
  },
  toStored(record) {
    return { ...record };
  },
};
