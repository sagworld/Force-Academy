function copyRecord(record) {
  return record && typeof record === "object" ? { ...record } : record;
}

export function createRecordMapper() {
  return {
    fromApi: copyRecord,
    fromStored: copyRecord,
    toApi: copyRecord,
    toStored: copyRecord,
  };
}
