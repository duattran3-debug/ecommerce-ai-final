import { Module } from '@nestjs/common';
import { RealtimeModule } from '../realtime/realtime.module';
import { ShopChatsController } from './shop-chats.controller';
import { ShopChatsService } from './shop-chats.service';

@Module({ imports: [RealtimeModule], controllers: [ShopChatsController], providers: [ShopChatsService] })
export class ShopChatsModule {}
