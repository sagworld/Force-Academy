import { createContext, useContext, useEffect, useState } from "react";
import {
  changePassword as changePasswordService,
  clearPersistedUser,
  getPersistedUser,
  persistUser,
} from "../../features/auth/index.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  useEffect(() => {
    let active = true;
    getPersistedUser()
      .then((persistedUser) => {
        if (active) setUser(persistedUser);
      })
      .catch((error) => {
        console.error("Could not restore the user session.", error);
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function loginUser(nextUser) {
    await persistUser(nextUser);
    setUser(nextUser);
  }

  async function logoutUser() {
    setUser(null);
    await clearPersistedUser();
  }

  function changePassword(role, username, currentPassword, nextPassword) {
    return changePasswordService(role, username, currentPassword, nextPassword);
  }

  return (
    <AuthContext.Provider value={{
      user, authLoading, loginUser, logoutUser, changePassword,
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
