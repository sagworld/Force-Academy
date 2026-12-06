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

export const groundLogMapper = {
  fromApi(record) {
    return {
      ...record,
      batch: record.batchName,
      shotPutThrows: record.shotPut || [],
      otherActivities: record.other || [],
    };
  },
  toApi(record) {
    return {
      studentId: record.studentId,
      date: record.date,
      runs: record.runs || [],
      shotPut: record.shotPutThrows || record.shotPut || [],
      other: record.otherActivities || record.other || [],
      notes: record.notes ?? "",
    };
  },
};

export const groundTargetsMapper = {
  fromApi(record) {
    return {
      run100mMaxSeconds: record.run100mMaxSeconds ?? null,
      run1600mMaxSeconds: record.run1600mMaxSeconds ?? null,
      shotPutMinMeters: record.shotPutMinMeters ?? null,
    };
  },
  toApi(record) {
    return {
      run100mMaxSeconds: record.run100mMaxSeconds ?? null,
      run1600mMaxSeconds: record.run1600mMaxSeconds ?? null,
      shotPutMinMeters: record.shotPutMinMeters ?? null,
    };
  },
};
