import { createContext, useContext, useState } from "react";
import { getStoredValue, removeStoredValue, setStoredValue } from "../../shared/storage/localStore.js";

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

  function loginUser(nextUser) {
    setUser(nextUser);
    setStoredValue("veer-academy-user", JSON.stringify(nextUser));
  }

  function logoutUser() {
    setUser(null);
    removeStoredValue("veer-academy-user");
  }

  return (
    <AuthContext.Provider value={{ user, setUser, loginUser, logoutUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider.");
  return context;
}
