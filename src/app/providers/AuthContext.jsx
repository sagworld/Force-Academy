import { createContext, useContext, useState } from "react";
import { getStoredValue, removeStoredValue, setStoredValue } from "../../shared/storage/localStore.js";
import {
  changePassword as changePasswordService,
  clearAuthToken,
} from "../../features/auth/index.js";

const AuthContext = createContext(null);

function readUser() {
  try {
    return JSON.parse(getStoredValue("veer-academy-user"));
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(readUser);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  function loginUser(nextUser) {
    setUser(nextUser);
    setStoredValue("veer-academy-user", JSON.stringify(nextUser));
  }

  function logoutUser() {
    setUser(null);
    removeStoredValue("veer-academy-user");
    clearAuthToken().catch((error) => {
      console.error("Could not clear the authentication token.", error);
    });
  }

  function changePassword(role, username, currentPassword, nextPassword) {
    return changePasswordService(role, username, currentPassword, nextPassword);
  }

  return (
    <AuthContext.Provider value={{
      user, setUser, loginUser, logoutUser, changePassword,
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
