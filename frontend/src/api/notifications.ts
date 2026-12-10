import { http } from '@/lib/http';
import type { NotificationView, Paginated } from '@/types/api';

export const notificationsApi = {
  list: (page = 1, limit = 20, unreadOnly = false) =>
    http.get<Paginated<NotificationView>>('/notifications', { params: { page, limit, unreadOnly: unreadOnly || undefined } }).then((r) => r.data),
  unreadCount: () => http.get<{ count: number }>('/notifications/unread-count').then((r) => r.data.count),
  markRead: (id: string) => http.patch(`/notifications/${id}/read`).then(() => undefined),
  markAllRead: () => http.patch('/notifications/read-all').then(() => undefined),
};
