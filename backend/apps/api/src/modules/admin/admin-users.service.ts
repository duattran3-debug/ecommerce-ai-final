import { Injectable, NotFoundException } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { paginate } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { PUBLIC_USER_SELECT } from '../users/user.select';
import { ListUsersQuery } from './dto/admin-queries.dto';

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(q: ListUsersQuery) {
    const where = {
      role: q.role,
      status: q.status,
      ...(q.q ? { email: { contains: q.q, mode: 'insensitive' as const } } : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.user.findMany({ where, orderBy: { createdAt: 'desc' }, skip: q.skip, take: q.limit, select: PUBLIC_USER_SELECT }),
      this.prisma.user.count({ where }),
    ]);
    return paginate(data, total, q);
  }

  async changeStatus(adminId: string, userId: string, to: 'active' | 'locked') {
    if (adminId === userId) throw new AppException(400, 'CANNOT_LOCK_SELF', 'You cannot change your own account status');
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, status: true } });
    if (!user) throw new NotFoundException('User not found');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: userId },
        // Locking also kills the refresh token, so the user is out within the access-token lifetime (15m).
        data: { status: to, ...(to === 'locked' ? { refreshTokenHash: null } : {}) },
        select: PUBLIC_USER_SELECT,
      });
      await this.audit.log(
        { actorId: adminId, actorType: 'user', action: 'user.status_changed', entity: 'user', entityId: userId, detail: { from: user.status, to } },
        tx,
      );
      return updated;
    });
  }
}
