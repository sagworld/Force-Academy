function pick(record, fields) {
  return Object.fromEntries(fields
    .filter((field) => record[field] !== undefined)
    .map((field) => [field, record[field]]));
}

export const studentMapper = {
  fromApi(record) {
    return {
      ...record,
      course: record.courseName,
      batch: record.batchName,
    };
  },
  fromStored(record) {
    return { ...record };
  },
  toApi(record) {
    const payload = pick(record, [
      "name", "email", "phone", "parentPhone", "courseId", "batchId", "status", "joinedOn",
    ]);
    if (payload.email === "") payload.email = null;
    if (payload.courseId === "") payload.courseId = null;
    if (payload.batchId === "") payload.batchId = null;
    return payload;
  },
  toStored(record) {
    return { ...record };
  },
};
