import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { API_URL } from './config';
import { tokens } from './tokens';
import type { AuthTokens } from '@/types/api';

export const http = axios.create({ baseURL: API_URL, timeout: 30_000 });
/** Interceptor-free client used only for /auth/refresh (exported so tests can stub its adapter). */
export const authClient = axios.create({ baseURL: API_URL, timeout: 30_000 });

let onSessionExpired: () => void = () => undefined;
export const setSessionExpiredHandler = (fn: () => void): void => { onSessionExpired = fn; };

let refreshing: Promise<string> | null = null;

/** Single-flight refresh: parallel 401s share one /auth/refresh call (the backend rotates the token). */
export function refreshAccessToken(): Promise<string> {
  refreshing ??= (async () => {
    const refreshToken = tokens.getRefresh();
    if (!refreshToken) throw new Error('NO_REFRESH_TOKEN');
    const { data } = await authClient.post<AuthTokens>('/auth/refresh', { refreshToken });
    tokens.set(data.accessToken, data.refreshToken);
    return data.accessToken;
  })().finally(() => { refreshing = null; });
  return refreshing;
}

http.interceptors.request.use((config) => {
  const token = tokens.getAccess();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

type Retryable = InternalAxiosRequestConfig & { _retried?: boolean };
const isAuthRoute = (url?: string): boolean => /\/auth\/(login|register|refresh)/.test(url ?? '');

http.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as Retryable | undefined;
    if (error.response?.status !== 401 || !original || original._retried || isAuthRoute(original.url)) {
      throw error;
    }
    original._retried = true;
    try {
      const access = await refreshAccessToken();
      original.headers.Authorization = `Bearer ${access}`;
      return http(original);
    } catch {
      tokens.clear();
      onSessionExpired();
      throw error;
    }
  },
);

/** Drops undefined / empty values so they are not sent as "?q=undefined". */
export function cleanParams<T extends object>(params: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''),
  ) as Partial<T>;
}
