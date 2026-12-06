export const noteMapper = {
  fromApi(record) {
    return {
      ...record,
      name: record.title,
      attachment: record.file,
    };
  },
  toApi(record) {
    const values = {};
    if (record.title !== undefined || record.name !== undefined) {
      values.title = record.title ?? record.name;
    }
    for (const field of ["subject", "description", "status"]) {
      if (record[field] !== undefined) values[field] = record[field];
    }
    if (Object.prototype.hasOwnProperty.call(record, "fileId")) {
      values.fileId = record.fileId;
    }
    return values;
  },
};
