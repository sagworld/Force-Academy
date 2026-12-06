export const resultMapper = {
  fromApi(record) {
    return {
      ...record,
      name: record.studentName,
      batch: record.batchName,
      scoreDisplay: `${record.score} / ${record.total}`,
    };
  },
};
