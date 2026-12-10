import { AxiosError, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authClient, http, setSessionExpiredHandler } from './http';
import { tokens } from './tokens';

const reply = (config: InternalAxiosRequestConfig, status: number, data: unknown): AxiosResponse =>
  ({ config, status, data, statusText: '', headers: {} });
const fail401 = (config: InternalAxiosRequestConfig) =>
  new AxiosError('401', 'ERR', config, undefined, reply(config, 401, { code: 'UNAUTHORIZED' }));

describe('http auth interceptor', () => {
  beforeEach(() => { localStorage.clear(); tokens.clear(); });

  it('refreshes ONCE for parallel 401s and retries each request with the new token', async () => {
    tokens.set('old', 'refresh-1');
    const refresh = vi.fn(async (config: InternalAxiosRequestConfig) =>
      reply(config, 200, { accessToken: 'new', refreshToken: 'refresh-2' }));
    authClient.defaults.adapter = refresh as AxiosAdapter;
    http.defaults.adapter = (async (config: InternalAxiosRequestConfig) => {
      if (config.headers.Authorization === 'Bearer old') throw fail401(config);
      return reply(config, 200, { auth: config.headers.Authorization });
    }) as AxiosAdapter;

    const [a, b] = await Promise.all([http.get('/cart'), http.get('/orders')]);

    expect(refresh).toHaveBeenCalledOnce();
    expect(a.data).toEqual({ auth: 'Bearer new' });
    expect(b.data).toEqual({ auth: 'Bearer new' });
    expect(tokens.getRefresh()).toBe('refresh-2'); // rotated token persisted
  });

  it('signs the user out when the refresh fails', async () => {
    const expired = vi.fn();
    setSessionExpiredHandler(expired);
    tokens.set('old', 'refresh-1');
    authClient.defaults.adapter = (async (config: InternalAxiosRequestConfig) => { throw fail401(config); }) as AxiosAdapter;
    http.defaults.adapter = (async (config: InternalAxiosRequestConfig) => { throw fail401(config); }) as AxiosAdapter;

    await expect(http.get('/cart')).rejects.toBeDefined();
    expect(expired).toHaveBeenCalledOnce();
    expect(tokens.getAccess()).toBeNull();
    expect(tokens.getRefresh()).toBeNull();
  });

  it('does not try to refresh for failed logins', async () => {
    const refresh = vi.fn();
    authClient.defaults.adapter = refresh as unknown as AxiosAdapter;
    http.defaults.adapter = (async (config: InternalAxiosRequestConfig) => { throw fail401(config); }) as AxiosAdapter;
    await expect(http.post('/auth/login', {})).rejects.toBeDefined();
    expect(refresh).not.toHaveBeenCalled();
  });
});
