import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api, { registerUnauthorizedHandler } from '../api/axios';

const AuthContext = createContext(null);

function safeReadStoredUser() {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    localStorage.removeItem('user');
    return null;
  }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [user, setUser] = useState(() => safeReadStoredUser());
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('token')));
  const [watchlist, setWatchlist] = useState(() => safeReadStoredUser()?.watchList || []);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken(null);
    setUser(null);
    setWatchlist([]);
    setLoading(false);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(logout);
    return () => registerUnauthorizedHandler(null);
  }, [logout]);

  const refreshUser = useCallback(async () => {
    const activeToken = localStorage.getItem('token');
    if (!activeToken) {
      setLoading(false);
      return null;
    }
    try {
      const res = await api.get('/auth/me');
      const freshUser = res.data.user;
      localStorage.setItem('user', JSON.stringify(freshUser));
      setUser(freshUser);
      setWatchlist(freshUser.watchList || []);
      return freshUser;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      refreshUser();
    } else {
      setLoading(false);
    }
  }, [token, refreshUser]);

  const fetchWatchlist = useCallback(async () => {
    if (!localStorage.getItem('token')) return;
    try {
      const res = await api.get('/stocks/watchlist');
      setWatchlist(res.data.watchList || []);
    } catch {
      // ignore transient errors
    }
  }, []);

  const addToWatchlist = async (rawSymbol) => {
    const symbol = String(rawSymbol).trim().toUpperCase();
    const res = await api.post('/stocks/watchlist', { symbol });
    const next = res.data.watchList || [...new Set([...watchlist, symbol])];
    setWatchlist(next);
    return next;
  };

  const removeFromWatchlist = async (rawSymbol) => {
    const symbol = String(rawSymbol).trim().toUpperCase();
    const res = await api.delete(`/stocks/watchlist/${symbol}`);
    const next = res.data.watchList || watchlist.filter((s) => s !== symbol);
    setWatchlist(next);
    return next;
  };

  const isInWatchlist = (rawSymbol) => watchlist.includes(String(rawSymbol || '').toUpperCase());

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    const { token: jwt, userData } = res.data;
    localStorage.setItem('token', jwt);
    localStorage.setItem('user', JSON.stringify(userData));
    setToken(jwt);
    setUser(userData);
    setWatchlist(userData.watchList || []);
    return res.data;
  };

  const signup = async (firstName, lastName, email, password) => {
    const res = await api.post('/auth/signup', { firstName, lastName, email, password });
    if (res.data?.token && res.data?.userData) {
      localStorage.setItem('token', res.data.token);
      localStorage.setItem('user', JSON.stringify(res.data.userData));
      setToken(res.data.token);
      setUser(res.data.userData);
      setWatchlist(res.data.userData.watchList || []);
    }
    return res.data;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        watchlist,
        login,
        signup,
        logout,
        refreshUser,
        addToWatchlist,
        removeFromWatchlist,
        isInWatchlist,
        fetchWatchlist,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
