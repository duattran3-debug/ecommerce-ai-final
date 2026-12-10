import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { AuthUser } from '../../common/types/auth.types';
import { MockCallbackDto } from './dto/mock-callback.dto';
import type { MomoNotification } from './momo-signature';
import { MomoSignatureGuard } from './momo-signature.guard';
import { MockSignatureGuard } from './mock-signature.guard';
import { PaymentsService } from './payments.service';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('methods')
  methods() {
    return this.payments.publicMethods();
  }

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

  @Post(':orderId/momo')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('customer')
  createMomoPayment(
    @CurrentUser() user: AuthUser,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ) {
    return this.payments.createMomoPayment(user.id, orderId);
  }

  // MoMo calls this server-to-server. Access is authenticated with MoMo's HMAC-SHA256 IPN signature.
  @Post('momo/ipn')
  @HttpCode(204)
  @UseGuards(MomoSignatureGuard)
  async momoIpn(@Body() body: MomoNotification): Promise<void> {
    await this.payments.handleMomoNotification(body);
  }
}
