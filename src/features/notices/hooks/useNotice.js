import useCollection from "../../../shared/hooks/useCollection.js";
import { noticeService } from "../services/noticeService.js";

export default function useNotice(user) {
  return useCollection(noticeService, user);
}
