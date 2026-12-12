import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Check, X } from "lucide-react";
import { useAuth } from "./providers/AuthContext.jsx";
import { useUI } from "./providers/UIContext.jsx";
import AuthLayout from "../shared/components/layout/AuthLayout.jsx";
import AppLayout from "../shared/components/layout/AppLayout.jsx";
import RoleRoute from "./routes/RoleRoute.jsx";
import ProtectedRoute from "./routes/ProtectedRoute.jsx";

const LoginPage = lazy(() => import("../features/auth/pages/LoginPage.jsx"));
const ChangePasswordPage = lazy(() => import("../features/auth/pages/ChangePasswordPage.jsx"));
const DashboardPage = lazy(() => import("../features/dashboard/pages/DashboardPage.jsx"));
const NoticeBoardPage = lazy(() => import("../features/notices/pages/NoticeBoardPage.jsx"));
const AcademyProfilePage = lazy(() => import("../features/academy-profile/pages/AcademyProfilePage.jsx"));
const CoursesPage = lazy(() => import("../features/courses/pages/CoursesPage.jsx"));
const StudentsPage = lazy(() => import("../features/students/pages/StudentsPage.jsx"));
const StudentDetailPage = lazy(() => import("../features/students/pages/StudentDetailPage.jsx"));
const AdmissionsPage = lazy(() => import("../features/admissions/pages/AdmissionsPage.jsx"));
const AttendancePage = lazy(() => import("../features/attendance/pages/AttendancePage.jsx"));
const GroundManagementPage = lazy(() => import("../features/ground-management/pages/GroundManagementPage.jsx"));
const FeesPage = lazy(() => import("../features/fees/pages/FeesPage.jsx"));
const TimetablePage = lazy(() => import("../features/timetable/pages/TimetablePage.jsx"));
const TrainersPage = lazy(() => import("../features/trainers/pages/TrainersPage.jsx"));
const NotesPage = lazy(() => import("../features/notes/pages/NotesPage.jsx"));
const ExaminationsPage = lazy(() => import("../features/examinations/pages/ExaminationsPage.jsx"));
const PrimePaperSettingPage = lazy(() => import("../features/examinations/pages/PrimePaperSettingPage.jsx"));
const PrimeAcademyConnectorsPage = lazy(() => import("../features/examinations/pages/PrimeAcademyConnectorsPage.jsx"));
const ResultsPage = lazy(() => import("../features/results/pages/ResultsPage.jsx"));
const SelectionPage = lazy(() => import("../features/selections/pages/SelectionPage.jsx"));
const NotFoundPage = lazy(() => import("../shared/components/layout/NotFoundPage.jsx"));

function RouteFallback() {
  return <div className="route-loading" role="status">Loading...</div>;
}

function LazyPage({ component: Component }) {
  return <Suspense fallback={<RouteFallback />}><Component /></Suspense>;
}

function DashboardRedirect() {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  const destination = user.mustChangePassword
    ? "/change-password"
    : user.role === "prime" ? "/paper-setting" : "/dashboard";
  return <Navigate to={destination} replace />;
}

function AuthEventBridge() {
  const navigate = useNavigate();
  const location = useLocation();
  const { toast, setToast } = useUI();
  const { refreshUser } = useAuth();

  useEffect(() => {
    const handleSessionExpired = () => {
      if (location.pathname !== "/login") setToast("Session expired");
      navigate("/login", { replace: true });
    };
    const handlePasswordChangeRequired = () => {
      setToast("Please change your password to continue.");
      refreshUser()
        .catch((error) => console.error("Could not refresh the account session.", error))
        .finally(() => navigate("/change-password", { replace: true }));
    };

    window.addEventListener("auth:session-expired", handleSessionExpired);
    window.addEventListener("auth:password-change-required", handlePasswordChangeRequired);
    return () => {
      window.removeEventListener("auth:session-expired", handleSessionExpired);
      window.removeEventListener("auth:password-change-required", handlePasswordChangeRequired);
    };
  }, [location.pathname, navigate, refreshUser, setToast]);

  useEffect(() => {
    if (location.pathname !== "/login" || !toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [location.pathname, setToast, toast]);

  return location.pathname === "/login" && toast
    ? <div className="toast-message" role="status">
      <span className="toast-check"><Check size={14} /></span>
      {toast}
      <button onClick={() => setToast("")} aria-label="Dismiss notification"><X size={14} /></button>
    </div>
    : null;
}

export default function AppRouter() {
  return <BrowserRouter>
    <AuthEventBridge />
    <Routes>
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LazyPage component={LoginPage} />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route path="/change-password" element={<LazyPage component={ChangePasswordPage} />} />
        <Route element={<AppLayout />}>
          <Route index element={<DashboardRedirect />} />
          <Route path="paper-setting" element={<RoleRoute allowed={["prime"]}><LazyPage component={PrimePaperSettingPage} /></RoleRoute>} />
          <Route path="academy-connectors" element={<RoleRoute allowed={["prime"]}><LazyPage component={PrimeAcademyConnectorsPage} /></RoleRoute>} />
          <Route path="dashboard" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={DashboardPage} /></RoleRoute>} />
          <Route path="notices" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={NoticeBoardPage} /></RoleRoute>} />
          <Route path="academy-profile" element={<RoleRoute allowed={["admin"]}><LazyPage component={AcademyProfilePage} /></RoleRoute>} />
          <Route path="courses-batches" element={<RoleRoute allowed={["admin", "student"]}><LazyPage component={CoursesPage} /></RoleRoute>} />
          <Route path="courses" element={<Navigate to="/courses-batches" replace />} />
          <Route path="students" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={StudentsPage} /></RoleRoute>} />
          <Route path="students/:id" element={<RoleRoute allowed={["admin"]}><LazyPage component={StudentDetailPage} /></RoleRoute>} />
          <Route path="admissions" element={<RoleRoute allowed={["admin"]}><LazyPage component={AdmissionsPage} /></RoleRoute>} />
          <Route path="batches" element={<Navigate to="/courses-batches?tab=batches" replace />} />
          <Route path="attendance" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={AttendancePage} /></RoleRoute>} />
          <Route path="ground-management" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={GroundManagementPage} /></RoleRoute>} />
          <Route path="fees" element={<RoleRoute allowed={["admin", "student"]}><LazyPage component={FeesPage} /></RoleRoute>} />
          <Route path="timetable" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={TimetablePage} /></RoleRoute>} />
          <Route path="teachers" element={<RoleRoute allowed={["admin"]}><LazyPage component={TrainersPage} /></RoleRoute>} />
          <Route path="notes" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={NotesPage} /></RoleRoute>} />
          <Route path="examinations" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={ExaminationsPage} /></RoleRoute>} />
          <Route path="results" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={ResultsPage} /></RoleRoute>} />
          <Route path="selection" element={<RoleRoute allowed={["admin"]}><LazyPage component={SelectionPage} /></RoleRoute>} />
          <Route path="*" element={<LazyPage component={NotFoundPage} />} />
        </Route>
      </Route>
      <Route path="*" element={<DashboardRedirect />} />
    </Routes>
  </BrowserRouter>;
}
