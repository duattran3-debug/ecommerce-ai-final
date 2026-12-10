import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { Paginated, paginate } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type { ListNotificationsQuery } from './dto/notifications-query.dto';
import {
  NotificationRow,
  NotificationType,
  NotificationView,
  toView,
} from './notifications.types';

export interface PushTarget {
  room: 'user' | 'shop';
  id: string; // user id or seller (shop) id
  event: string; // socket event name, e.g. 'order.status_changed'
  payload: Record<string, unknown>; // ids + status + message only, nothing sensitive (design 9.2)
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /**
   * 1) SAVE the notification, 2) push to the socket. Step 2 can fail or have nobody listening: the row is the record.
   * A failure of step 1 is logged, never thrown: a notification problem must not break the order flow.
   */
  async notify(
    userId: string,
    n: {
      type: NotificationType;
      title: string;
      body: string;
      payload: Prisma.InputJsonValue;
    },
    push?: PushTarget,
  ): Promise<void> {
    let saved: NotificationRow;
    try {
      saved = (await this.prisma.notification.create({
        data: { userId, ...n },
      })) as NotificationRow;
    } catch (e) {
      this.logger.error(
        `could not save ${n.type} notification for ${userId}: ${(e as Error).message}`,
      );
      return;
    }
    try {
      this.realtime.emitToUser(userId, 'notification', toView(saved));
      if (push) {
        if (push.room === 'user')
          this.realtime.emitToUser(push.id, push.event, push.payload);
        else this.realtime.emitToShop(push.id, push.event, push.payload);
      }
    } catch (e) {
      this.logger.warn(
        `push failed (notification ${saved.id} is saved): ${(e as Error).message}`,
      );
    }
  }

  /** Push only, nothing stored (cart sync between tabs). */
  pushToUser(
    userId: string,
    event: string,
    payload: Record<string, unknown>,
  ): void {
    try {
      this.realtime.emitToUser(userId, event, payload);
    } catch (e) {
      this.logger.warn(`push ${event} failed: ${(e as Error).message}`);
    }
  }

  // ---------------------------------------------------------------- REST (own notifications only)

  async list(
    userId: string,
    q: ListNotificationsQuery,
  ): Promise<Paginated<NotificationView>> {
    const where = { userId, ...(q.unreadOnly ? { isRead: false } : {}) };
    const [total, rows] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: q.skip,
        take: q.limit,
      }) as Promise<NotificationRow[]>,
    ]);
    return paginate(rows.map(toView), total, q);
  }

  async unreadCount(userId: string): Promise<{ count: number }> {
    return {
      count: await this.prisma.notification.count({
        where: { userId, isRead: false },
      }),
    };
  }

  /** Someone else's notification behaves like a missing one (404). Marking an already-read one is fine. */
  async markRead(userId: string, id: string): Promise<NotificationView> {
    const row = (await this.prisma.notification.findFirst({
      where: { id, userId },
    })) as NotificationRow | null;
    if (!row) throw new NotFoundException('Notification not found');
    if (!row.isRead)
      await this.prisma.notification.updateMany({
        where: { id, userId },
        data: { isRead: true },
      });
    return toView({ ...row, isRead: true });
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return { updated: count };
  }
}
