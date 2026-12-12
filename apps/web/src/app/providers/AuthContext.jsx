import { createContext, useContext, useEffect, useState } from "react";
import {
  authenticate,
  changePassword as changePasswordService,
  getCurrentUser,
  logout as logoutService,
} from "../../features/auth/index.js";
import { getPortalMode, setPortalMode } from "../../services/portalMode.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  useEffect(() => {
    let active = true;
    getCurrentUser()
      .then((currentUser) => {
        if (active) setUser(currentUser);
      })
      .catch((error) => {
        console.error("Could not check the current session.", error);
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const clearSession = () => setUser(null);
    window.addEventListener("auth:session-expired", clearSession);
    return () => window.removeEventListener("auth:session-expired", clearSession);
  }, []);

  async function loginUser(identifier, password, portalMode = getPortalMode()) {
    setPortalMode(portalMode);
    const nextUser = await authenticate(identifier, password);
    setUser(nextUser);
    return nextUser;
  }

  async function logoutUser() {
    try {
      await logoutService();
    } finally {
      setUser(null);
    }
  }

  async function changePassword(currentPassword, newPassword) {
    const refreshedUser = await changePasswordService(currentPassword, newPassword);
    if (refreshedUser) setUser(refreshedUser);
    return Boolean(refreshedUser);
  }

  async function refreshUser() {
    const currentUser = await getCurrentUser();
    setUser(currentUser);
    return currentUser;
  }

  return (
    <AuthContext.Provider value={{
      user, authLoading, loginUser, logoutUser, changePassword, refreshUser,
      passwordModalOpen, setPasswordModalOpen,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider.");
  return context;
}
