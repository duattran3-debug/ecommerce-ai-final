import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../../common/types/auth.types';
import { RealtimeGateway } from '../realtime/realtime.gateway';

const chatInclude = {
  customer: { select: { id: true, fullName: true } },
  seller: { select: { id: true, shopName: true, userId: true } },
  messages: {
    orderBy: { createdAt: 'asc' as const },
    take: 100,
    include: { sender: { select: { id: true, fullName: true } } },
  },
};

@Injectable()
export class ShopChatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async list(user: AuthUser) {
    const where = await this.scope(user);
    const chats = await this.prisma.shopChat.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: { ...chatInclude, messages: { orderBy: { createdAt: 'desc' as const }, take: 1, include: chatInclude.messages.include } },
    });
    return chats.map((chat) => ({ ...chat, messages: chat.messages.reverse() }));
  }

  async get(user: AuthUser, id: string) {
    const chat = await this.prisma.shopChat.findUnique({
      where: { id },
      include: chatInclude,
    });
    if (!chat || !(await this.canAccess(user, chat.userId, chat.sellerId))) {
      throw new NotFoundException('Conversation not found');
    }
    return chat;
  }

  async start(user: AuthUser, sellerId: string, content: string) {
    const seller = await this.prisma.sellerProfile.findFirst({
      where: { id: sellerId, status: 'active' },
      select: { id: true },
    });
    if (!seller) throw new NotFoundException('Shop not found');
    const chat = await this.prisma.shopChat.upsert({
      where: { userId_sellerId: { userId: user.id, sellerId } },
      create: { userId: user.id, sellerId },
      update: {},
    });
    await this.send(user, chat.id, content);
    return this.get(user, chat.id);
  }

  async send(user: AuthUser, id: string, rawContent: string) {
    const chat = await this.prisma.shopChat.findUnique({ where: { id } });
    if (!chat || !(await this.canAccess(user, chat.userId, chat.sellerId))) {
      throw new NotFoundException('Conversation not found');
    }
    const content = rawContent.trim();
    if (!content) throw new BadRequestException('Message cannot be empty');
    const message = await this.prisma.shopChatMessage.create({
      data: { conversationId: id, senderId: user.id, content },
      include: { sender: { select: { id: true, fullName: true } } },
    });
    await this.prisma.shopChat.update({ where: { id }, data: { updatedAt: new Date() } });
    const event = { conversationId: id, messageId: message.id };
    if (user.role === 'customer') {
      this.realtime.emitToShop(chat.sellerId, 'shop_chat.message', event);
    } else {
      this.realtime.emitToUser(chat.userId, 'shop_chat.message', event);
    }
    return message;
  }

  private async scope(user: AuthUser): Promise<{ userId: string } | { sellerId: string }> {
    if (user.role === 'customer') return { userId: user.id };
    const shop = await this.prisma.sellerProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!shop) throw new NotFoundException('Shop not found');
    return { sellerId: shop.id };
  }

  private async canAccess(user: AuthUser, userId: string, sellerId: string) {
    if (user.role === 'customer') return userId === user.id;
    if (user.role !== 'seller') return false;
    const shop = await this.prisma.sellerProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
    return shop?.id === sellerId;
  }
}
