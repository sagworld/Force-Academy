import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../providers/AuthContext.jsx";

export default function ProtectedRoute() {
  const { user, authLoading } = useAuth();
  const location = useLocation();
  if (authLoading) return <div className="route-loading" role="status">Loading...</div>;
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: location }} />;
}
