import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../providers/AuthContext.jsx";

export default function ProtectedRoute() {
  const { user, authLoading } = useAuth();
  const location = useLocation();
  if (authLoading) return <div className="route-loading" role="status">Loading...</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (user.mustChangePassword && location.pathname !== "/change-password") {
    return <Navigate to="/change-password" replace />;
  }
  if (!user.mustChangePassword && location.pathname === "/change-password") {
    return <Navigate to="/dashboard" replace />;
  }
  return <Outlet />;
}
