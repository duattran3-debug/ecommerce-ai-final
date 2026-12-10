import { http } from '@/lib/http';
import type { AuthTokens, User } from '@/types/api';

export interface RegisterInput { email: string; password: string; fullName: string; phone?: string }

export const authApi = {
  login: (email: string, password: string) =>
    http.post<AuthTokens>('/auth/login', { email, password }).then((r) => r.data),
  register: (input: RegisterInput) => http.post<User>('/auth/register', input).then((r) => r.data),
  me: () => http.get<User>('/auth/me').then((r) => r.data),
  logout: () => http.post('/auth/logout').then(() => undefined),
};
