import { create } from 'zustand';
import { authApi, type RegisterInput } from '@/api/auth';
import { refreshAccessToken, setSessionExpiredHandler } from '@/lib/http';
import { queryClient } from '@/lib/queryClient';
import { tokens } from '@/lib/tokens';
import type { User } from '@/types/api';

type Status = 'booting' | 'anonymous' | 'authenticated';
interface AuthState {
  status: Status;
  user: User | null;
  bootstrap: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (input: RegisterInput) => Promise<User>;
  /** Re-issue tokens and re-read the user: needed after an admin approves a shop (role changes). */
  reloadSession: () => Promise<User>;
  logout: () => Promise<void>;
}

const anonymous = { status: 'anonymous' as const, user: null };

export const useAuth = create<AuthState>((set, get) => ({
  status: 'booting',
  user: null,

  async bootstrap() {
    if (!tokens.getRefresh()) return set(anonymous);
    try {
      await refreshAccessToken();
      set({ status: 'authenticated', user: await authApi.me() });
    } catch {
      tokens.clear();
      set(anonymous);
    }
  },

  async login(email, password) {
    const t = await authApi.login(email, password);
    tokens.set(t.accessToken, t.refreshToken);
    const user = await authApi.me();
    queryClient.clear();
    set({ status: 'authenticated', user });
    return user;
  },

  async register(input) {
    await authApi.register(input);
    return get().login(input.email, input.password);
  },

  async reloadSession() {
    await refreshAccessToken();
    const user = await authApi.me();
    set({ user });
    return user;
  },

  async logout() {
    try { await authApi.logout(); } catch { /* token may already be invalid: still sign out locally */ }
    tokens.clear();
    queryClient.clear();
    set(anonymous);
  },
}));

setSessionExpiredHandler(() => {
  queryClient.clear();
  useAuth.setState(anonymous);
});
