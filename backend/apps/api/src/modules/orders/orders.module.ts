import { Module } from '@nestjs/common';
import { CartModule } from '../cart/cart.module';
import { OrderLifecycleService } from './order-lifecycle.service';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { SellerOrdersController } from './seller-orders.controller';
import { SellerOrdersService } from './seller-orders.service';
import { VouchersModule } from '../vouchers/vouchers.module';

@Module({
  imports: [CartModule, VouchersModule],
  controllers: [OrdersController, SellerOrdersController],
  providers: [OrdersService, SellerOrdersService, OrderLifecycleService],
  exports: [OrdersService, OrderLifecycleService],
})
export class OrdersModule {}
