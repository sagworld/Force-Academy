import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { noticeMapper } from "../mappers/noticeMapper.js";

export const USE_MOCK = false;
export const noticeService = createCollectionService("notices", null, {
  mapper: noticeMapper,
  useMock: USE_MOCK,
  endpoint: "notices",
});
export async function getNoticesForUser(user) {
  return (await noticeService.list({ page: 1, pageSize: 100, user })).data;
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
