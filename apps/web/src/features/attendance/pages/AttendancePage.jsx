import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useBatch } from "../../batches/index.js";
import { useStudent } from "../../students/index.js";
import { useAttendance, saveAttendanceRecords } from "../index.js";
import { ClassAttendance } from "../index.js";
import { translate } from "../../../shared/i18n/index.js";

export default function AttendancePage() {
  const { user } = useAuth();
  const { locale, setToast } = useUI();
  const studentsState = useStudent(user, { page: 1, pageSize: 100 });
  const batchesState = useBatch(user, { page: 1, pageSize: 100 });
  const attendanceState = useAttendance(user);
  const { data: students } = studentsState;
  const { data: batches } = batchesState;
  const { data: records } = attendanceState;
  const t = (value) => translate(locale, value);

  const error = studentsState.error || batchesState.error || attendanceState.error;
  const loading = studentsState.loading || batchesState.loading || attendanceState.loading;
  if (error) return <div className="content-area"><div className="form-error" role="alert">{t("Could not load attendance. Please try again.")}<button type="button" className="button button-outline" onClick={() => Promise.all([studentsState.refresh(), batchesState.refresh(), attendanceState.refresh()])}>{t("Retry")}</button></div></div>;
  if (loading) return <div className="content-area" role="status">{t("Loading...")}</div>;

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
