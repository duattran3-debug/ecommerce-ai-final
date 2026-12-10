import { http } from '@/lib/http';

export interface ShopChatMessage {
  id: string;
  senderId: string;
  content: string;
  createdAt: string;
  sender: { id: string; fullName: string };
}

export interface ShopChat {
  id: string;
  userId: string;
  sellerId: string;
  updatedAt: string;
  customer: { id: string; fullName: string };
  seller: { id: string; shopName: string; userId: string };
  messages: ShopChatMessage[];
}

export const shopChatsApi = {
  list: () => http.get<ShopChat[]>('/shop-chats').then((r) => r.data),
  get: (id: string) => http.get<ShopChat>(`/shop-chats/${id}`).then((r) => r.data),
  send: (id: string, content: string) => http.post<ShopChatMessage>(`/shop-chats/${id}/messages`, { content }).then((r) => r.data),
  start: (sellerId: string, content: string) => http.post<ShopChat>(`/shop-chats/sellers/${sellerId}/messages`, { content }).then((r) => r.data),
};
