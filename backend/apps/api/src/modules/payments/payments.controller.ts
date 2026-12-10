import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { MockCallbackDto } from './dto/mock-callback.dto';
import { MockSignatureGuard } from './mock-signature.guard';
import { PaymentsService } from './payments.service';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  // Not JWT-protected on purpose: it is called by the (mock) gateway. Authentication = HMAC of the raw body.
  @Post(':orderId/mock-callback')
  @HttpCode(200)
  @UseGuards(MockSignatureGuard)
  @ApiHeader({
    name: 'x-signature',
    description:
      'hex HMAC-SHA256(rawBody, PAYMENT_MOCK_SECRET); see `npm run sign-callback`',
  })
  mockCallback(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: MockCallbackDto,
  ) {
    return this.payments.handleMockCallback(orderId, dto);
  }
}
