import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { findStudentForUser } from "../../../shared/utils/identity.js";

function selectNoticesForUser(user, data) {
  const notices = Array.isArray(data.notices) ? data.notices : [];
  if (user?.role !== "student") return notices;
  const student = findStudentForUser(data.students || [], user);
  return notices.filter((notice) => notice.status?.toLowerCase() === "published"
    && ["All students", "All batches", student?.batch].includes(notice.audience || "All students"));
}

export const noticeService = createCollectionService("notices", selectNoticesForUser);
export function getNoticesForUser(user) {
  return noticeService.getForUserSync(user);
}
export const getNotices = noticeService.getAll;
export const getNoticeById = noticeService.getById;
export const createNotice = noticeService.create;
export const updateNotice = noticeService.update;
export const deleteNotice = noticeService.remove;
