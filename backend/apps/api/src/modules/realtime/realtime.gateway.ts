import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import type { JwtPayload } from '../../common/types/auth.types';
import { PrismaService } from '../../prisma/prisma.service';

export const userRoom = (userId: string) => `user:${userId}`;
export const shopRoom = (sellerId: string) => `shop:${sellerId}`;

/**
 * Push channel only: the database is the source of truth (design 9). Clients can NOT choose rooms:
 * there is no subscribe handler, rooms are assigned here from the verified token.
 * Handshake: io(url + '/realtime', { auth: { token: '<access JWT>' } }). A bad token never connects (connect_error).
 */
@WebSocketGateway({ namespace: '/realtime' })
export class RealtimeGateway implements OnGatewayInit {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer() private server?: Namespace;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  afterInit(server: Namespace): void {
    server.use((socket, next) => {
      this.authenticate(socket)
        .then(() => next())
        .catch(() => next(new Error('unauthorized'))); // same message for every failure: reveals nothing
    });
  }

  private async authenticate(socket: Socket): Promise<void> {
    const auth = socket.handshake.auth as { token?: unknown } | undefined;
    const token = typeof auth?.token === 'string' ? auth.token : '';
    const payload = await this.jwt.verifyAsync<JwtPayload>(token, {
      secret: this.config.getOrThrow<string>('JWT_SECRET'),
    });
    if (payload.typ !== 'access' || !payload.role || !payload.sub)
      throw new Error('not an access token');

    await socket.join(userRoom(payload.sub));
    if (payload.role === 'seller') {
      const shop = (await this.prisma.sellerProfile.findUnique({
        where: { userId: payload.sub },
        select: { id: true },
      })) as { id: string } | null;
      if (shop) await socket.join(shopRoom(shop.id));
    }
    socket.data = { userId: payload.sub, role: payload.role };
  }

  /** Never throws: realtime is best effort (the notification row is already saved). */
  emitToUser(userId: string, event: string, payload: unknown): void {
    this.emit(userRoom(userId), event, payload);
  }

  emitToShop(sellerId: string, event: string, payload: unknown): void {
    this.emit(shopRoom(sellerId), event, payload);
  }

  private emit(room: string, event: string, payload: unknown): void {
    try {
      this.server?.to(room).emit(event, payload);
    } catch (e) {
      this.logger.warn(
        `emit ${event} -> ${room} failed: ${(e as Error).message}`,
      );
    }
  }
}
