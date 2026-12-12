import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useBatch } from "../../batches/index.js";
import { useCourse } from "../../courses/index.js";
import { ClassAttendance, saveAttendanceRecords } from "../index.js";
import { translate } from "../../../shared/i18n/index.js";

export default function AttendancePage() {
  const { user } = useAuth();
  const { locale, setToast } = useUI();
  const lookupUser = user.role === "student" ? null : user;
  const batchesState = useBatch(lookupUser, { page: 1, pageSize: 100 });
  const coursesState = useCourse(lookupUser, { page: 1, pageSize: 100 });
  const { data: batches } = batchesState;
  const { data: courses } = coursesState;
  const t = (value) => translate(locale, value);

  async function saveAttendance(date, batchId, records, options = {}) {
    try {
      await saveAttendanceRecords(date, batchId, records, options);
      setToast(t("Attendance saved."));
    } catch (error) {
      console.error("Could not save attendance.", error);
      throw error;
    }
  }

  const error = batchesState.error || coursesState.error;
  if (error) {
    return <div className="content-area"><div className="form-error" role="alert">
      {error.message || t("Could not load attendance. Please try again.")}
      <button
        type="button"
        className="button button-outline"
        onClick={() => Promise.all([batchesState.refresh(), coursesState.refresh()])}
      >
        {t("Retry")}
      </button>
    </div></div>;
  }
  if (batchesState.loading || coursesState.loading) {
    return <div className="content-area" role="status">{t("Loading...")}</div>;
  }

  return <ClassAttendance
    user={user}
    courses={courses}
    batches={batches}
    onSave={saveAttendance}
    locale={locale}
  />;
}
