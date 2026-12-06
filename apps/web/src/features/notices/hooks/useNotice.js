import useCollection from "../../../shared/hooks/useCollection.js";
import { noticeService } from "../services/noticeService.js";

export default function useNotice(user, query = {}) {
  return useCollection(noticeService, user, query);
}
