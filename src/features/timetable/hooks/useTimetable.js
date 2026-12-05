import useCollection from "../../../shared/hooks/useCollection.js";
import { timetableService } from "../services/timetableService.js";

export default function useTimetable(user) {
  return useCollection(timetableService, user);
}
