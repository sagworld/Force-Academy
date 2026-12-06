function toIstInput(value) {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const fields = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${fields.year}-${fields.month}-${fields.day}T${fields.hour}:${fields.minute}`;
}

function fromIstInput(value) {
  if (!value) return null;
  const parsed = new Date(`${value}:00+05:30`);
  if (!Number.isFinite(parsed.getTime())) throw new Error("Enter a valid India Standard Time.");
  return parsed.toISOString();
}

export const examinationMapper = {
  fromApi(record) {
    return {
      ...record,
      name: record.title,
      dateTime: toIstInput(record.scheduledAt),
      closesAtInput: toIstInput(record.closesAt),
      duration: `${record.durationMinutes} min`,
      batchIds: (record.batches || []).map((batch) => batch.id),
      questions: (record.questions || []).map((question) => ({
        ...question,
        answer: question.options[question.correctIndex],
      })),
    };
  },
  toApi(record) {
    return {
      title: record.title ?? record.name,
      subject: record.subject,
      description: record.description ?? null,
      scheduledAt: record.scheduledAt ?? fromIstInput(record.dateTime),
      closesAt: record.closesAt === undefined
        ? fromIstInput(record.closesAtInput)
        : record.closesAt,
      durationMinutes: Number(record.durationMinutes ?? String(record.duration || "").match(/\d+/)?.[0]),
      batchIds: record.batchIds,
      attachmentFileId: record.attachmentFileId ?? null,
    };
  },
};
