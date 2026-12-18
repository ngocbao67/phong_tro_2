import { refreshAuth, subscribeAuth, logoutAuth } from '../services/auth';
import React, { createContext, useContext, useState, useEffect } from 'react';
import { User } from '../types';
import { api } from '../services/api';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, pass: string) => Promise<void>;
  loginWithGoogle: (credential: string) => Promise<void>;
  register: (data: { full_name: string; email: string; phone?: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  authError: string;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const refreshUser = async () => {
    try { await refreshAuth(); setAuthError(''); setLoading(false); }
    catch (error) {
      if (error instanceof Error && error.message === 'AUTH_REQUEST_SUPERSEDED') return;
      if (error instanceof Error && error.message === 'AUTH_SESSION_ENDED') {
        setUser(null); setLoading(false);
        setAuthError(current => current.includes('Phiên đăng nhập đã được nâng cấp.') ? current : '');
      }
      else setAuthError('Chưa thể kết nối để khôi phục đăng nhập. Hãy thử lại.');
    }
  };
  useEffect(() => {
    const legacy = localStorage.getItem('phongtro_tn_token');
    localStorage.removeItem('phongtro_tn_token');
    if (legacy) setAuthError('Phiên đăng nhập đã được nâng cấp. Vui lòng đăng nhập lại một lần.');
    const unsubscribe = subscribeAuth(next => { setUser(next); setLoading(false); });
    void refreshUser();
    return unsubscribe;
  }, []);

  const login = async (email: string, pass: string) => {
    const res = await api.login(email, pass);
    setUser(res.user); setLoading(false); setAuthError('');
  };

  const loginWithGoogle = async (credential: string) => {
    const res = await api.loginWithGoogle(credential);
    setUser(res.user); setLoading(false); setAuthError('');
  };

  const register = async (data: { full_name: string; email: string; phone?: string; password: string }) => {
    const res = await api.register(data);
    setUser(res.user); setLoading(false); setAuthError('');
  };

  const logout = async () => {
    try { await logoutAuth(); setAuthError(''); }
    catch (error) { setAuthError(error instanceof Error ? error.message : 'Chưa thể đăng xuất'); }
  };

  return (
    <AuthContext.Provider
      value={{
        authError,
        user,
        loading,
        login,
        loginWithGoogle,
        register,
        logout,
        refreshUser,
      }}
    >
      {authError && <div role="alert" className="bg-amber-50 p-3 text-center text-sm">{authError} <button onClick={() => void refreshUser()}>Thử lại</button></div>}
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
