import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch, setSessionExpiredHandler } from '../api/client';
import { User } from '../api/types';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  daySeconds: number;
  serverOffsetMs: number;
  sessionExpired: boolean;
  login: (username: string, password: string) => Promise<User>;
  logout: () => void;
  clearSessionExpired: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem('imdx_token')
  );
  const [user, setUser] = useState<User | null>(() => {
    const raw = localStorage.getItem('imdx_user');
    if (!raw) return null;
    try {
      return JSON.parse(raw) as User;
    } catch {
      return null;
    }
  });
  const [daySeconds, setDaySeconds] = useState<number>(86400);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setSessionExpired(true);
    });
  }, []);

  useEffect(() => {
    apiFetch<{ day_seconds: number; server_time?: string }>('/config')
      .then((cfg) => {
        if (cfg.day_seconds > 0) setDaySeconds(cfg.day_seconds);
        if (cfg.server_time) {
          setServerOffsetMs(Date.parse(cfg.server_time) - Date.now());
        }
      })
      .catch(() => {
        // default 86400
      });
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await apiFetch<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    localStorage.setItem('imdx_token', res.token);
    localStorage.setItem('imdx_user', JSON.stringify(res.user));
    setToken(res.token);
    setUser(res.user);
    setSessionExpired(false);
    return res.user;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('imdx_token');
    localStorage.removeItem('imdx_user');
    queryClient.clear();
    setToken(null);
    setUser(null);
    setSessionExpired(false);
  }, [queryClient]);

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        daySeconds,
        serverOffsetMs,
        sessionExpired,
        login,
        logout,
        clearSessionExpired,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
