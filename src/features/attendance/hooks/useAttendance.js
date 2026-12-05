import useCollection from "../../../shared/hooks/useCollection.js";
import { attendanceService, saveAttendanceRecords } from "../services/attendanceService.js";

export default function useAttendance(user) {
  return { ...useCollection(attendanceService, user), saveAttendanceRecords };
}
