import useCollection from "../../../shared/hooks/useCollection.js";
import { noticeService } from "../services/noticeService.js";

export default function useNotice() {
  return useCollection(noticeService);
}
