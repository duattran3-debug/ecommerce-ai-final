import { io, type Socket } from 'socket.io-client';
import { WS_URL } from './config';
import { refreshAccessToken } from './http';
import { tokens } from './tokens';

/** One socket per signed-in session. The server joins rooms; the client never chooses them. */
export function createRealtimeSocket(): Socket {
  const socket = io(`${WS_URL}/realtime`, {
    auth: (cb) => cb({ token: tokens.getAccess() }),
    autoConnect: false,
  });
  // Handshake rejected (expired access token): refresh once, then reconnect with the new token.
  socket.on('connect_error', async (err) => {
    if (err.message !== 'unauthorized') return;
    try {
      await refreshAccessToken();
      socket.connect();
    } catch { /* session is over: the http layer already signed the user out */ }
  });
  return socket;
}
