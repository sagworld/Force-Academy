import { Navigate } from "react-router-dom";
import { useAuth } from "../providers/AuthContext.jsx";

export default function RoleRoute({ allowed, children }) {
  const { user } = useAuth();
  return allowed.includes(user?.role) ? children : <Navigate to="/dashboard" replace />;
}
