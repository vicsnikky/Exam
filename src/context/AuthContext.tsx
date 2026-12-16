import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { User } from '../types/index.ts';

interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (token: string, user: User) => void;
  logout: () => void;
  refreshUser: () => Promise<User | null>;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  token: null,
  login: () => {},
  logout: () => {},
  refreshUser: async () => null,
  isLoading: true,
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const raw = sessionStorage.getItem('sqams_user') || localStorage.getItem('sqams_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('sqams_token') || localStorage.getItem('sqams_token');
    } catch {
      return null;
    }
  });
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    try {
      const savedToken = sessionStorage.getItem('sqams_token') || localStorage.getItem('sqams_token');
      const savedUser = sessionStorage.getItem('sqams_user') || localStorage.getItem('sqams_user');
      // Only block briefly if token exists without cached user profile
      return Boolean(savedToken && !savedUser);
    } catch {
      return false;
    }
  });

  const tokenRef = React.useRef<string | null>(token);
  tokenRef.current = token;

  const refreshUser = useCallback(async (explicitToken?: string | null): Promise<User | null> => {
    const activeToken =
      explicitToken ||
      tokenRef.current ||
      sessionStorage.getItem('sqams_token') ||
      localStorage.getItem('sqams_token');
    if (!activeToken) return null;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${activeToken}` },
        signal: controller.signal,
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.user) {
          setUser(data.user);
          sessionStorage.setItem('sqams_user', JSON.stringify(data.user));
          localStorage.setItem('sqams_user', JSON.stringify(data.user));
          return data.user;
        }
      }
    } catch (err) {
      console.warn('Auth user refresh deferred:', err);
    } finally {
      clearTimeout(timeoutId);
    }
    return null;
  }, []);

  useEffect(() => {
    const savedToken = sessionStorage.getItem('sqams_token') || localStorage.getItem('sqams_token');
    const savedUser = sessionStorage.getItem('sqams_user') || localStorage.getItem('sqams_user');
    if (savedToken) {
      sessionStorage.setItem('sqams_token', savedToken);
      if (savedUser) {
        sessionStorage.setItem('sqams_user', savedUser);
        setIsLoading(false);
        // Sync live user profile silently in background without blocking UI
        refreshUser(savedToken);
      } else {
        refreshUser(savedToken).finally(() => setIsLoading(false));
      }
    } else {
      setIsLoading(false);
    }

    const handleClassTeachersUpdated = () => {
      refreshUser();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshUser();
      }
    };

    window.addEventListener('fis:class-teachers-updated', handleClassTeachersUpdated);
    window.addEventListener('fis:teachers-updated', handleClassTeachersUpdated);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('fis:class-teachers-updated', handleClassTeachersUpdated);
      window.removeEventListener('fis:teachers-updated', handleClassTeachersUpdated);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshUser]);

  const login = (newToken: string, newUser: User) => {
    tokenRef.current = newToken;
    setToken(newToken);
    setUser(newUser);
    setIsLoading(false);
    sessionStorage.setItem('sqams_token', newToken);
    sessionStorage.setItem('sqams_user', JSON.stringify(newUser));
    localStorage.setItem('sqams_token', newToken);
    localStorage.setItem('sqams_user', JSON.stringify(newUser));
    // Immediately sync with server /api/auth/me to fetch canonical role flags
    refreshUser(newToken);
  };

  const logout = () => {
    tokenRef.current = null;
    setToken(null);
    setUser(null);
    setIsLoading(false);
    sessionStorage.removeItem('sqams_token');
    sessionStorage.removeItem('sqams_user');
    localStorage.removeItem('sqams_token');
    localStorage.removeItem('sqams_user');
  };

  return (
    <AuthContext.Provider value={{ user, token, login, logout, refreshUser, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
