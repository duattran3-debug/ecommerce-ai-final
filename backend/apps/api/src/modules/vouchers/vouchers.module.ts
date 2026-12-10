import { Module } from '@nestjs/common';
import { CartModule } from '../cart/cart.module';
import { VouchersController } from './vouchers.controller';
import { VouchersService } from './vouchers.service';

@Module({ imports: [CartModule], controllers: [VouchersController], providers: [VouchersService], exports: [VouchersService] })
export class VouchersModule {}
