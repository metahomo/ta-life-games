import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';

export interface User { id: number; username: string; display_name: string; role: string; role_label: string; perms: string[]; learner_id: number | null }
interface Auth { user: User | null; ready: boolean; login: (u: string, p: string) => Promise<void>; logout: () => Promise<void>; can: (perm: string) => boolean; refresh: () => Promise<void> }
const Ctx = createContext<Auth>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const refresh = useCallback(async () => { try { setUser((await api('/auth/me')).user); } finally { setReady(true); } }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const login = async (username: string, password: string) => { setUser((await api('/auth/login', { body: { username, password } })).user); };
  const logout = async () => { await api('/auth/logout', { body: {} }); setUser(null); };
  const can = (p: string) => !!user?.perms.includes(p);
  return <Ctx.Provider value={{ user, ready, login, logout, can, refresh }}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
