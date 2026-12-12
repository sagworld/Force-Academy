function toPaise(value) {
  if (value === null || value === undefined || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : null;
}

function pick(record, fields) {
  return Object.fromEntries(fields
    .filter((field) => record[field] !== undefined)
    .map((field) => [field, record[field]]));
}

export const batchMapper = {
  fromApi(record) {
    return {
      ...record,
      course: record.courseName,
      trainer: record.trainerName,
      schedule: record.scheduleText,
      feeAmount: record.feePaise == null ? null : record.feePaise / 100,
    };
  },
  fromStored(record) {
    return { ...record };
  },
  toApi(record) {
    const payload = pick(record, ["name", "courseId", "trainerId", "status", "startTime", "endTime"]);
    if (payload.trainerId === "") payload.trainerId = null;
    if (record.scheduleText !== undefined || record.schedule !== undefined) {
      payload.scheduleText = record.scheduleText ?? record.schedule;
    }
    if (record.feePaise !== undefined || record.feeAmount !== undefined) {
      payload.feePaise = record.feePaise ?? toPaise(record.feeAmount);
    }
    return payload;
  },
  toStored(record) {
    return { ...record };
  },
};
