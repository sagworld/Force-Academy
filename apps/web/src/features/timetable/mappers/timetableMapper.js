function pick(record, fields) {
  return Object.fromEntries(fields
    .filter((field) => record[field] !== undefined)
    .map((field) => [field, record[field]]));
}

export const timetableMapper = {
  fromApi(record) {
    return {
      ...record,
      name: record.title,
      day: record.dayOfWeek,
      batch: record.batchName,
      trainer: record.trainerName,
    };
  },
  fromStored(record) {
    return { ...record };
  },
  toApi(record) {
    const payload = pick(record, [
      "activityType", "batchId", "trainerId", "dayOfWeek", "startTime", "endTime", "location", "status",
    ]);
    if (record.title !== undefined || record.name !== undefined) {
      payload.title = record.title ?? record.name;
    }
    if (record.dayOfWeek === undefined && record.day !== undefined) payload.dayOfWeek = record.day;
    if (payload.trainerId === "") payload.trainerId = null;
    return payload;
  },
  toStored(record) {
    return { ...record };
  },
};
