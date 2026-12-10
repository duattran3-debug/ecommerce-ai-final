import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Socket } from 'socket.io-client';
import { createRealtimeSocket } from '@/lib/socket';
import { qk } from '@/lib/queryKeys';
import { RT } from '@/lib/realtimeEvents';
import { toast } from '@/store/toast';
import { useAuth } from '@/store/auth';
import type { NotificationView } from '@/types/api';

/** Keeps server-state caches in sync with pushed events. Notifications are stored server-side, so a missed push is recovered by refetching. */
export function useRealtime(): void {
  const userId = useAuth((s) => s.user?.id);
  const qc = useQueryClient();

  useEffect(() => {
    if (!userId) return;
    const socket: Socket = createRealtimeSocket();

    const refreshNotifications = () => {
      void qc.invalidateQueries({ queryKey: qk.notifications });
    };
    socket.on(RT.notification, (n: NotificationView) => {
      toast.info(n.title);
      refreshNotifications();
    });
    socket.on(RT.orderStatusChanged, () => {
      void qc.invalidateQueries({ queryKey: qk.ordersAll });
      void qc.invalidateQueries({ queryKey: ['order'] });
    });
    socket.on(RT.paymentUpdated, () => {
      void qc.invalidateQueries({ queryKey: qk.ordersAll });
      void qc.invalidateQueries({ queryKey: ['order'] });
    });
    socket.on(RT.orderCreated, () => {
      void qc.invalidateQueries({ queryKey: qk.sellerOrders });
      void qc.invalidateQueries({ queryKey: qk.sellerDashboard });
    });
    socket.on(RT.cartUpdatedByAi, () => {
      void qc.invalidateQueries({ queryKey: qk.cart }); // multi-tab sync (design 9.3)
    });
    socket.on(RT.shopChatMessage, () => {
      void qc.invalidateQueries({ queryKey: ['shop-chats'] });
    });
    // After a reconnect, catch up on anything missed while offline.
    socket.io.on('reconnect', refreshNotifications);

    socket.connect();
    return () => { socket.removeAllListeners(); socket.disconnect(); };
  }, [userId, qc]);
}
