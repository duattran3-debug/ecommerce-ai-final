import { http } from '@/lib/http';
import type { ChatResult, ConversationView } from '@/types/api';

export const aiApi = {
  chat: (message: string, conversationId?: string) =>
    http.post<ChatResult>('/ai/chat', { message, conversationId }).then((r) => r.data),
  conversation: (id: string) => http.get<ConversationView>(`/ai/conversations/${id}`).then((r) => r.data),
};
