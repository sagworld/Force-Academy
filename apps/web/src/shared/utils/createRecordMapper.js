import { removePlaintextPasswordFields } from "../storage/privacy.js";

function copyRecord(record) {
  return record && typeof record === "object" ? removePlaintextPasswordFields(record) : record;
}

export function createRecordMapper() {
  return {
    fromApi: copyRecord,
    fromStored: copyRecord,
    toApi: copyRecord,
    toStored: copyRecord,
  };
}
