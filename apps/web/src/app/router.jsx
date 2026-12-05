import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./providers/AuthContext.jsx";
import AuthLayout from "../shared/components/layout/AuthLayout.jsx";
import AppLayout from "../shared/components/layout/AppLayout.jsx";
import RoleRoute from "./routes/RoleRoute.jsx";
import ProtectedRoute from "./routes/ProtectedRoute.jsx";

const LoginPage = lazy(() => import("../features/auth/pages/LoginPage.jsx"));
const DashboardPage = lazy(() => import("../features/dashboard/pages/DashboardPage.jsx"));
const NoticeBoardPage = lazy(() => import("../features/notices/pages/NoticeBoardPage.jsx"));
const AcademyProfilePage = lazy(() => import("../features/academy-profile/pages/AcademyProfilePage.jsx"));
const StudentsPage = lazy(() => import("../features/students/pages/StudentsPage.jsx"));
const StudentDetailPage = lazy(() => import("../features/students/pages/StudentDetailPage.jsx"));
const AdmissionsPage = lazy(() => import("../features/admissions/pages/AdmissionsPage.jsx"));
const BatchesPage = lazy(() => import("../features/batches/pages/BatchesPage.jsx"));
const AttendancePage = lazy(() => import("../features/attendance/pages/AttendancePage.jsx"));
const GroundManagementPage = lazy(() => import("../features/ground-management/pages/GroundManagementPage.jsx"));
const FeesPage = lazy(() => import("../features/fees/pages/FeesPage.jsx"));
const TimetablePage = lazy(() => import("../features/timetable/pages/TimetablePage.jsx"));
const TrainersPage = lazy(() => import("../features/trainers/pages/TrainersPage.jsx"));
const NotesPage = lazy(() => import("../features/notes/pages/NotesPage.jsx"));
const ExaminationsPage = lazy(() => import("../features/examinations/pages/ExaminationsPage.jsx"));
const ResultsPage = lazy(() => import("../features/results/pages/ResultsPage.jsx"));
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
  return <Navigate to={user ? "/dashboard" : "/login"} replace state={{ from: location }} />;
}

export default function AppRouter() {
  return <BrowserRouter>
    <Routes>
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LazyPage component={LoginPage} />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardRedirect />} />
          <Route path="dashboard" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={DashboardPage} /></RoleRoute>} />
          <Route path="notices" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={NoticeBoardPage} /></RoleRoute>} />
          <Route path="academy-profile" element={<RoleRoute allowed={["admin"]}><LazyPage component={AcademyProfilePage} /></RoleRoute>} />
          <Route path="students" element={<RoleRoute allowed={["admin"]}><LazyPage component={StudentsPage} /></RoleRoute>} />
          <Route path="students/:id" element={<RoleRoute allowed={["admin"]}><LazyPage component={StudentDetailPage} /></RoleRoute>} />
          <Route path="admissions" element={<RoleRoute allowed={["admin"]}><LazyPage component={AdmissionsPage} /></RoleRoute>} />
          <Route path="batches" element={<RoleRoute allowed={["admin"]}><LazyPage component={BatchesPage} /></RoleRoute>} />
          <Route path="attendance" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={AttendancePage} /></RoleRoute>} />
          <Route path="ground-management" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={GroundManagementPage} /></RoleRoute>} />
          <Route path="fees" element={<RoleRoute allowed={["admin", "student"]}><LazyPage component={FeesPage} /></RoleRoute>} />
          <Route path="timetable" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={TimetablePage} /></RoleRoute>} />
          <Route path="teachers" element={<RoleRoute allowed={["admin"]}><LazyPage component={TrainersPage} /></RoleRoute>} />
          <Route path="notes" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={NotesPage} /></RoleRoute>} />
          <Route path="examinations" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={ExaminationsPage} /></RoleRoute>} />
          <Route path="results" element={<RoleRoute allowed={["admin", "teacher", "student"]}><LazyPage component={ResultsPage} /></RoleRoute>} />
          <Route path="*" element={<LazyPage component={NotFoundPage} />} />
        </Route>
      </Route>
      <Route path="*" element={<DashboardRedirect />} />
    </Routes>
  </BrowserRouter>;
}
