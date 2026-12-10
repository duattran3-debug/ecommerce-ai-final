import { Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import type { AuthUser } from '../../common/types/auth.types';
import { SendMessageDto } from './dto/send-message.dto';
import { ShopChatsService } from './shop-chats.service';

@ApiTags('shop-chats')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('shop-chats')
export class ShopChatsController {
  constructor(private readonly chats: ShopChatsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) { return this.chats.list(user); }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.chats.get(user, id); }

  @Post('sellers/:sellerId/messages')
  start(@CurrentUser() user: AuthUser, @Param('sellerId', ParseUUIDPipe) sellerId: string, @Body() dto: SendMessageDto) {
    if (user.role !== 'customer') throw new ForbiddenException('Only customers can start a shop conversation');
    return this.chats.start(user, sellerId, dto.content);
  }

  @Post(':id/messages')
  send(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SendMessageDto) {
    return this.chats.send(user, id, dto.content);
  }
}
