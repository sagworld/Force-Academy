import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useBatch } from "../../batches/index.js";
import { useStudent } from "../../students/index.js";
import { useAttendance, saveAttendanceRecords } from "../index.js";
import { ClassAttendance } from "../index.js";

export default function AttendancePage() {
  const { user } = useAuth();
  const { locale, setToast } = useUI();
  const { data: students } = useStudent(user);
  const { data: batches } = useBatch(user);
  const { data: records } = useAttendance(user);

  async function saveAttendance(date, markedRecords, scopedStudentIds) {
    try {
      await saveAttendanceRecords(date, markedRecords, scopedStudentIds);
      setToast("Attendance saved.");
    } catch (error) {
      console.error("Could not save attendance.", error);
      setToast("Could not save attendance. Please try again.");
    }
  }

  return <ClassAttendance
    user={user}
    students={students}
    batches={batches}
    records={records}
    onSave={saveAttendance}
    locale={locale}
  />;
}
