import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useDashboardData } from "../../dashboard/index.js";
import { StudentOverviewModal } from "../index.js";
import { translate } from "../../../shared/i18n/index.js";

export default function StudentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { locale } = useUI();
  const { data, loading, error, refresh } = useDashboardData(user);
  const t = (value) => translate(locale, value);
  if (error) return <div className="content-area"><div className="form-error" role="alert">{t("Could not load this student. Please try again.")} <button type="button" className="button button-outline" onClick={refresh}>{t("Retry")}</button></div></div>;
  if (loading || !data) return <div className="content-area" role="status">{t("Loading...")}</div>;
  const student = data.students.find((record) => record.id === id);
  if (!student) return <div className="data-page"><h1>Student not found</h1></div>;
  return <StudentOverviewModal
    student={student}
    data={data}
    onClose={() => navigate("/students")}
    locale={locale}
  />;
}
