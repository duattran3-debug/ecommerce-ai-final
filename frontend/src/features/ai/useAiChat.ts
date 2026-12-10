import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { aiApi } from '@/api/ai';
import { errorMessage, toAppError } from '@/lib/errors';
import { qk } from '@/lib/queryKeys';
import { useAuth } from '@/store/auth';
import type { ChatItem } from './chatTypes';

const storageKey = (userId: string) => `shopai.aiConversation.${userId}`;
const read = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string | null): void => {
  try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* storage unavailable */ }
};
let seq = 0;
const nextId = () => `local-${++seq}`;

export function useAiChat() {
  const userId = useAuth((s) => s.user!.id);
  const qc = useQueryClient();
  const [conversationId, setConversationId] = useState<string | null>(() => read(storageKey(userId)));
  const [items, setItems] = useState<ChatItem[]>([]);
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const loadedFor = useRef<string | null>(null);

  const persistId = useCallback((id: string | null) => { setConversationId(id); write(storageKey(userId), id); }, [userId]);

  // Restore the previous conversation once (text only; cards are not stored).
  const loadHistory = useCallback(async () => {
    if (!conversationId || loadedFor.current === conversationId) return;
    loadedFor.current = conversationId;
    setLoadingHistory(true);
    try {
      const c = await aiApi.conversation(conversationId);
      setItems(c.messages.map((m) => ({ id: m.id, role: m.role, content: m.content })));
    } catch (e) {
      if (toAppError(e).status === 404) persistId(null); // expired / foreign conversation
    } finally { setLoadingHistory(false); }
  }, [conversationId, persistId]);

  const send = useCallback(async (message: string) => {
    const text = message.trim();
    if (!text || sending) return;
    setItems((prev) => [...prev, { id: nextId(), role: 'user', content: text }]);
    setSending(true);
    try {
      const res = await aiApi.chat(text, conversationId ?? undefined);
      loadedFor.current = res.conversationId;
      persistId(res.conversationId);
      qc.setQueryData(qk.cart, res.cart); // cart comes from the DB, never from LLM text
      setItems((prev) => [...prev, { id: nextId(), role: 'assistant', content: res.reply, productCards: res.productCards, actions: res.actions }]);
    } catch (e) {
      setItems((prev) => [...prev, { id: nextId(), role: 'assistant', content: errorMessage(e), failed: true }]);
    } finally { setSending(false); }
  }, [conversationId, persistId, qc, sending]);

  const reset = useCallback(() => { persistId(null); loadedFor.current = null; setItems([]); }, [persistId]);

  useEffect(() => { setItems([]); loadedFor.current = null; }, [userId]);

  return { items, sending, loadingHistory, send, reset, loadHistory, hasConversation: conversationId !== null };
}
