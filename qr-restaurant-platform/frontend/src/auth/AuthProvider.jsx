import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getStoredToken, storeToken } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getStoredToken());
  const [user, setUser] = useState(null);
  const [restaurant, setRestaurant] = useState(null);
  const [loading, setLoading] = useState(Boolean(token));

  const load = useCallback(async (activeToken) => {
    const current = activeToken ?? getStoredToken();
    if (!current) {
      setUser(null);
      setRestaurant(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await api('/api/auth/me', { token: current });
      setUser(data.user);
      setRestaurant(data.restaurant || null);
    } catch {
      storeToken(null);
      setToken(null);
      setUser(null);
      setRestaurant(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setRestaurant(null);
      setLoading(false);
      return;
    }
    load(token);
  }, [token, load]);

  useEffect(() => {
    const onExpired = () => {
      storeToken(null);
      setToken(null);
      setUser(null);
      setRestaurant(null);
    };
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  const login = useCallback((nextToken) => {
    storeToken(nextToken);
    setToken(nextToken);
    setLoading(true);
  }, []);

  const logout = useCallback(() => {
    storeToken(null);
    setToken(null);
    setUser(null);
    setRestaurant(null);
  }, []);

  const value = useMemo(
    () => ({
      token,
      user,
      restaurant,
      loading,
      login,
      logout,
      setRestaurant,
      refresh: () => load(token),
    }),
    [token, user, restaurant, loading, login, logout, load]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans un AuthProvider');
  return ctx;
}
