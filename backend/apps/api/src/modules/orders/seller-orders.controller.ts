import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentSeller } from '../../common/decorators/current-seller.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { SellerGuard } from '../../common/guards/seller.guard';
import type { SellerContext } from '../../common/types/seller.types';
import {
  ListSellerOrdersQuery,
  UpdateSellerOrderStatusDto,
} from './dto/seller-order.dto';
import { SellerOrdersService } from './seller-orders.service';

@ApiTags('seller-orders')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SellerGuard)
@Controller('seller/orders')
export class SellerOrdersController {
  constructor(private readonly orders: SellerOrdersService) {}

  @Get()
  list(
    @CurrentSeller() shop: SellerContext,
    @Query() q: ListSellerOrdersQuery,
  ) {
    return this.orders.list(shop, q);
  }

  @Get(':id')
  findOne(
    @CurrentSeller() shop: SellerContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.orders.findOne(shop, id);
  }

  @Patch(':id/status')
  changeStatus(
    @CurrentSeller() shop: SellerContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSellerOrderStatusDto,
  ) {
    return this.orders.changeStatus(shop, id, dto);
  }
}
