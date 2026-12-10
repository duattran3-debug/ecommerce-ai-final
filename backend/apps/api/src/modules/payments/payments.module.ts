import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { MockSignatureGuard } from './mock-signature.guard';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { MomoSignatureGuard } from './momo-signature.guard';

@Module({
  imports: [OrdersModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, MockSignatureGuard, MomoSignatureGuard],
})
export class PaymentsModule {}
