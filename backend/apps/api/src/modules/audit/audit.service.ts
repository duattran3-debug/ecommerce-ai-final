import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export interface AuditEntry {
  actorId: string | null; // the user id (for actorType 'ai' it is the user the AI acted for)
  actorType: 'user' | 'ai';
  action: string; // e.g. 'seller.status_changed'
  entity: string; // e.g. 'seller_profile'
  entityId?: string | null;
  detail?: { [key: string]: JsonValue };
}

interface AuditRow {
  actorId: string | null;
  actorType: 'user' | 'ai';
  action: string;
  entity: string;
  entityId: string | null;
  detail?: { [key: string]: JsonValue };
}

// Anything with auditLog.create: PrismaService OR a transaction client (so a change and its audit row commit together).
export interface AuditClient {
  auditLog: { create(args: { data: AuditRow }): Promise<unknown> };
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AuditEntry, client: AuditClient = this.prisma as unknown as AuditClient): Promise<void> {
    await client.auditLog.create({
      data: {
        actorId: entry.actorId,
        actorType: entry.actorType,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        detail: entry.detail,
      },
    });
  }
}
