import React, { createContext, useCallback, useContext, useState } from 'react';

interface AuthContextType {
  isAuthenticated: boolean;
  isLocked: boolean;
  login: () => void;
  logout: () => void;
  lock: () => void;
  unlock: () => void;
}

const AuthContext = createContext<AuthContextType>({
  isAuthenticated: false,
  isLocked: false,
  login: () => {},
  logout: () => {},
  lock: () => {},
  unlock: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLocked, setIsLocked] = useState(false);

  const login = useCallback(() => {
    setIsAuthenticated(true);
    setIsLocked(false);
  }, []);
  const logout = useCallback(() => {
    setIsAuthenticated(false);
    setIsLocked(false);
  }, []);
  const lock = useCallback(() => setIsLocked(true), []);
  const unlock = useCallback(() => setIsLocked(false), []);

  return (
    <AuthContext.Provider value={{ isAuthenticated, isLocked, login, logout, lock, unlock }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
