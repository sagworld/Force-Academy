function pick(record, fields) {
  return Object.fromEntries(fields
    .filter((field) => record[field] !== undefined)
    .map((field) => [field, record[field]]));
}

export const trainerMapper = {
  fromApi(record) {
    return { ...record, role: record.roleTitle };
  },
  fromStored(record) {
    return { ...record };
  },
  toApi(record) {
    const payload = pick(record, [
      "name", "email", "phone", "specialization", "roleTitle", "status", "color", "loginId", "batchIds",
    ]);
    if (payload.roleTitle === undefined && record.role !== undefined) payload.roleTitle = record.role;
    if (payload.color === undefined) payload.color = "sage";
    if (payload.email === "") payload.email = null;
    return payload;
  },
  toStored(record) {
    return { ...record };
  },
};
