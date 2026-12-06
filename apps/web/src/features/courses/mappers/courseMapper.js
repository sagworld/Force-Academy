function pick(record, fields) {
  return Object.fromEntries(fields
    .filter((field) => record[field] !== undefined)
    .map((field) => [field, record[field]]));
}

function toPaise(value) {
  if (value === null || value === undefined || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : null;
}

export const courseMapper = {
  fromApi(record) {
    return {
      ...record,
      feeAmount: record.defaultFeePaise == null ? null : record.defaultFeePaise / 100,
    };
  },
  fromStored(record) {
    return { ...record };
  },
  toApi(record) {
    const payload = pick(record, ["name", "status"]);
    if (record.defaultFeePaise !== undefined || record.feeAmount !== undefined) {
      payload.defaultFeePaise = record.defaultFeePaise ?? toPaise(record.feeAmount);
    }
    return payload;
  },
  toStored(record) {
    return { ...record };
  },
};
