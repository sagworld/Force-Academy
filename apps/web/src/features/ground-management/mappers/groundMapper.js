function pick(record, fields) {
  return Object.fromEntries(fields
    .filter((field) => record[field] !== undefined)
    .map((field) => [field, record[field]]));
}

export const groundMapper = {
  fromApi(record) {
    return { ...record, schedule: record.scheduleText };
  },
  fromStored(record) {
    return { ...record };
  },
  toApi(record) {
    const payload = pick(record, ["name", "type", "capacity", "status"]);
    if (record.scheduleText !== undefined || record.schedule !== undefined) {
      payload.scheduleText = record.scheduleText ?? record.schedule;
    }
    return payload;
  },
  toStored(record) {
    return { ...record };
  },
};
