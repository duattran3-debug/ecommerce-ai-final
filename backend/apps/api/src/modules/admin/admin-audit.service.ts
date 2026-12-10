import { Injectable } from '@nestjs/common';
import { Paginated, paginate } from '../../common/dto/pagination.dto';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import type { ListAuditLogsQuery } from './dto/audit-query.dto';

export interface AuditLogView {
  id: string;
  actorId: string | null;
  actorType: 'user' | 'ai';
  action: string;
  entity: string;
  entityId: string | null;
  detail: unknown;
  createdAt: Date;
}

@Injectable()
export class AdminAuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** Read-only, newest first. Nothing in the API can edit or delete audit rows. */
  async list(q: ListAuditLogsQuery): Promise<Paginated<AuditLogView>> {
    const from = q.from ? new Date(q.from) : undefined;
    const to = q.to ? new Date(q.to) : undefined;
    if (from && to && from > to)
      throw new AppException(
        400,
        'INVALID_DATE_RANGE',
        '"from" must not be after "to"',
      );

    const where = {
      ...(q.actorType ? { actorType: q.actorType } : {}),
      ...(q.entity ? { entity: q.entity } : {}),
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lte: to } : {}),
            },
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: q.skip,
        take: q.limit,
        select: {
          id: true,
          actorId: true,
          actorType: true,
          action: true,
          entity: true,
          entityId: true,
          detail: true,
          createdAt: true,
        },
      }) as Promise<AuditLogView[]>,
    ]);
    return paginate(rows, total, q);
  }
}
