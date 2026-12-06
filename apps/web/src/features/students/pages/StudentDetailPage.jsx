import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useDashboardData } from "../../dashboard/index.js";
import { StudentOverviewModal } from "../index.js";
import { getStudentById } from "../services/studentService.js";
import { translate } from "../../../shared/i18n/index.js";

export default function StudentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { locale } = useUI();
  const { data, loading, error, refresh } = useDashboardData(user);
  const [student, setStudent] = useState(null);
  const [studentLoading, setStudentLoading] = useState(true);
  const [studentError, setStudentError] = useState(null);
  const refreshStudent = useCallback(async () => {
    setStudentLoading(true);
    setStudentError(null);
    try {
      setStudent(await getStudentById(id, { user }));
    } catch (caughtError) {
      setStudentError(caughtError);
    } finally {
      setStudentLoading(false);
    }
  }, [id, user]);

  useEffect(() => {
    refreshStudent();
  }, [refreshStudent]);

  const t = (value) => translate(locale, value);
  if (error || studentError) return <div className="content-area"><div className="form-error" role="alert">{studentError?.status === 404 ? t("Student not found.") : t("Could not load this student. Please try again.")} <button type="button" className="button button-outline" onClick={() => Promise.all([refresh(), refreshStudent()])}>{t("Retry")}</button></div></div>;
  if (loading || studentLoading || !data) return <div className="content-area" role="status">{t("Loading...")}</div>;
  if (!student) return <div className="data-page"><h1>Student not found</h1></div>;
  return <StudentOverviewModal
    student={student}
    data={data}
    user={user}
    onClose={() => navigate("/students")}
    locale={locale}
  />;
}
