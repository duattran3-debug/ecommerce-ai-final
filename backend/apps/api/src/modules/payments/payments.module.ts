import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { MockSignatureGuard } from './mock-signature.guard';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';

@Module({
  imports: [OrdersModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, MockSignatureGuard],
})
export class PaymentsModule {}
