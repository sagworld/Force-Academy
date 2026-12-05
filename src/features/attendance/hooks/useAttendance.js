import useCollection from "../../../shared/hooks/useCollection.js";
import { attendanceService } from "../services/attendanceService.js";

export default function useAttendance() {
  return useCollection(attendanceService);
}
