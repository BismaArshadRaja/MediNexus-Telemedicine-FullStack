import { createContext, useContext, useEffect, useState } from "react";
import * as authService from "../services/authService";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(authService.getStoredUser());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // On first load, verify the stored token is still valid and refresh the user
    const initialToken = authService.getToken();
    if (!initialToken) {
      setLoading(false);
      return;
    }
    authService
      .fetchCurrentUser()
      .then((freshUser) => {
        if (authService.getToken() === initialToken) {
          authService.updateStoredUser(freshUser);
          setUser(freshUser);
        }
      })
      .catch(() => {
        if (authService.getToken() === initialToken) {
          authService.logout();
          setUser(null);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (credentials) => {
    const result = await authService.login(credentials);
    if (result && result.mfa_required) return result; // second step needed, not logged in yet
    setUser(result);
    return result;
  };

  const verifyMfa = async (payload) => {
    const loggedInUser = await authService.verifyMfa(payload);
    setUser(loggedInUser);
    return loggedInUser;
  };

  const register = async (payload) => {
    const newUser = await authService.register(payload);
    setUser(newUser);
    return newUser;
  };

  const logout = () => {
    authService.logout();
    setUser(null);
  };

  const refreshUser = async () => {
    const freshUser = await authService.fetchCurrentUser();
    authService.updateStoredUser?.(freshUser);
    setUser(freshUser);
    return freshUser;
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, verifyMfa, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return ctx;
}
