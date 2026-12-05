import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { findStudentForUser } from "../../../shared/utils/identity.js";
import { noticeMapper } from "../mappers/noticeMapper.js";

function selectNoticesForUser(user, data) {
  const notices = Array.isArray(data.notices) ? data.notices : [];
  if (user?.role === "admin") return notices;
  if (!["teacher", "student"].includes(user?.role)) return [];
  const student = findStudentForUser(data.students || [], user);
  const audience = user.role === "teacher"
    ? new Set((data.batches || [])
      .filter((batch) => batch.trainer === user.name)
      .map((batch) => batch.name))
    : new Set([student?.batch]);
  return notices.filter((notice) => {
    if (notice.status?.toLowerCase() !== "published") return false;
    const noticeAudience = notice.audience || "All students";
    return ["All students", "All batches"].includes(noticeAudience) || audience.has(noticeAudience);
  });
}

export const USE_MOCK = true;
export const noticeService = createCollectionService("notices", selectNoticesForUser, {
  mapper: noticeMapper,
  useMock: USE_MOCK,
  endpoint: "notices",
});
export async function getNoticesForUser(user) {
  return noticeService.getForUser(user);
}
export async function getNotices(user) {
  return noticeService.getAll(user);
}
export async function getNoticeById(id, options) {
  return noticeService.getById(id, options);
}
export async function createNotice(record) {
  return noticeService.create(record);
}
export async function updateNotice(id, record) {
  return noticeService.update(id, record);
}
export async function deleteNotice(id) {
  return noticeService.remove(id);
}
