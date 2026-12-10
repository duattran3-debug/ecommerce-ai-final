// Access token lives in memory only; the refresh token is persisted so a reload keeps the session.
const REFRESH_KEY = 'shopai.refreshToken';
let accessToken: string | null = null;
type Listener = (token: string | null) => void;
const listeners = new Set<Listener>();

export const tokens = {
  getAccess: (): string | null => accessToken,
  getRefresh(): string | null {
    try { return localStorage.getItem(REFRESH_KEY); } catch { return null; }
  },
  set(access: string, refresh: string): void {
    accessToken = access;
    try { localStorage.setItem(REFRESH_KEY, refresh); } catch { /* storage unavailable */ }
    listeners.forEach((l) => l(access));
  },
  clear(): void {
    accessToken = null;
    try { localStorage.removeItem(REFRESH_KEY); } catch { /* storage unavailable */ }
    listeners.forEach((l) => l(null));
  },
  /** Subscribe to access-token changes (the socket reconnects with the new token). */
  subscribe(l: Listener): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
