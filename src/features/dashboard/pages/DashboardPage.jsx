import { useAuth } from "../../../app/providers/AuthContext.jsx";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { useDashboardData } from "../index.js";
import { Dashboard, StudentDashboard, TeacherDashboard } from "../index.js";
import usePageNavigation from "../../../shared/hooks/usePageNavigation.js";

export default function DashboardPage() {
  const { user } = useAuth();
  const { locale } = useUI();
  const { data } = useDashboardData(user);
  const navigateToPage = usePageNavigation();
  if (user.role === "student") return <StudentDashboard user={user} data={data} onNavigate={navigateToPage} locale={locale} />;
  if (user.role === "teacher") return <TeacherDashboard user={user} data={data} onNavigate={navigateToPage} locale={locale} />;
  return <Dashboard data={data} onNavigate={navigateToPage} locale={locale} />;
}
