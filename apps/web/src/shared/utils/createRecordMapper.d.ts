interface RecordMapper {
  fromApi(record: unknown): unknown;
  fromStored(record: unknown): unknown;
  toApi(record: unknown): unknown;
  toStored(record: unknown): unknown;
}

export function createRecordMapper(): RecordMapper;
