import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useDashboardData } from "../index.js";
import { Dashboard, StudentDashboard, TeacherDashboard } from "../index.js";
import usePageNavigation from "../../../shared/hooks/usePageNavigation.js";
import { translate } from "../../../shared/i18n/index.js";

export default function DashboardPage() {
  const { user } = useAuth();
  const { locale } = useUI();
  const { data, loading, error, refresh } = useDashboardData(user);
  const navigateToPage = usePageNavigation();
  const t = (value) => translate(locale, value);
  if (error) return <div className="content-area"><div className="form-error" role="alert">{t("Could not load dashboard data. Please try again.")} <button type="button" className="button button-outline" onClick={refresh}>{t("Retry")}</button></div></div>;
  if (loading || !data) return <div className="content-area" role="status">{t("Loading...")}</div>;
  if (user.role === "student") return <StudentDashboard user={user} data={data} onNavigate={navigateToPage} locale={locale} />;
  if (user.role === "teacher") return <TeacherDashboard user={user} data={data} onNavigate={navigateToPage} locale={locale} />;
  return <Dashboard data={data} onNavigate={navigateToPage} locale={locale} />;
}
