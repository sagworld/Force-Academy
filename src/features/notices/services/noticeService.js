import { createCollectionService } from "../../../shared/storage/collectionStore.js";

export const noticeService = createCollectionService("notices");
export const getNotices = noticeService.getAll;
export const getNoticeById = noticeService.getById;
export const createNotice = noticeService.create;
export const updateNotice = noticeService.update;
export const deleteNotice = noticeService.remove;
