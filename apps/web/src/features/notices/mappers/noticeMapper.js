function pick(record, fields) {
  return Object.fromEntries(fields
    .filter((field) => record[field] !== undefined)
    .map((field) => [field, record[field]]));
}

export const noticeMapper = {
  fromApi(record) {
    const audienceType = record.audienceType || "all";
    return {
      ...record,
      name: record.title,
      date: record.publishedOn,
      audience: audienceType === "batch" ? record.batchName || "Specific batch" : "All students",
    };
  },
  fromStored(record) {
    return { ...record };
  },
  toApi(record) {
    const payload = pick(record, ["description", "audienceType", "batchId", "status"]);
    if (record.title !== undefined || record.name !== undefined) {
      payload.title = record.title ?? record.name;
    }
    if (record.publishedOn !== undefined || record.date !== undefined) {
      payload.publishedOn = record.publishedOn ?? record.date;
    }
    if (payload.publishedOn === "") payload.publishedOn = null;
    if (payload.audienceType === undefined && record.audience !== undefined) {
      payload.audienceType = record.audience === "All students" || record.audience === "All batches"
        ? "all"
        : "batch";
    }
    if (payload.audienceType === "all") delete payload.batchId;
    if (payload.batchId === "") payload.batchId = null;
    return payload;
  },
  toStored(record) {
    return { ...record };
  },
};
