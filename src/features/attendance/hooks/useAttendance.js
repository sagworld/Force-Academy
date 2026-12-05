import useCollection from "../../../shared/hooks/useCollection.js";
import { attendanceService } from "../services/attendanceService.js";
import { saveAttendanceRecords } from "../services/attendanceService.js";

export default function useAttendance(user) {
  return { ...useCollection(attendanceService, user), saveAttendanceRecords };
}
