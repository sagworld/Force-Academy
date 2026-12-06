import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useBatch } from "../../batches/index.js";
import { ClassAttendance, saveAttendanceRecords } from "../index.js";
import { translate } from "../../../shared/i18n/index.js";

export default function AttendancePage() {
  const { user } = useAuth();
  const { locale, setToast } = useUI();
  const batchesState = useBatch(user.role === "student" ? null : user, { page: 1, pageSize: 100 });
  const { data: batches } = batchesState;
  const t = (value) => translate(locale, value);

  async function saveAttendance(date, batchId, records) {
    try {
      await saveAttendanceRecords(date, batchId, records);
      setToast("Attendance saved.");
    } catch (error) {
      console.error("Could not save attendance.", error);
      throw error;
    }
  }

  if (batchesState.error) {
    return <div className="content-area"><div className="form-error" role="alert">
      {batchesState.error.message || t("Could not load attendance. Please try again.")}
      <button type="button" className="button button-outline" onClick={batchesState.refresh}>
        {t("Retry")}
      </button>
    </div></div>;
  }
  if (batchesState.loading) {
    return <div className="content-area" role="status">{t("Loading...")}</div>;
  }

  return <ClassAttendance
    user={user}
    batches={batches}
    onSave={saveAttendance}
    locale={locale}
  />;
}
