export interface RequestLogRecord {
  requestId: string;
  method: string;
  path: string;
  status: number;
  duration: number;
  userId: string | null;
}

export function writeRequestLog(record: RequestLogRecord, error?: Error): void {
  const entry = record.status >= 500
    ? {
        ...record,
        errorName: error?.name ?? "InternalServerError",
        errorMessage: error?.message ?? "Internal server error",
      }
    : record;
  const line = JSON.stringify(entry);
  if (record.status >= 500) console.error(line);
  else console.log(line);
}
