import { Body, Controller, Get, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { AuthUser } from '../../common/types/auth.types';
import { RegisterSellerDto } from './dto/register-seller.dto';
import { UpdateShopDto } from './dto/update-shop.dto';
import { SellerService } from './seller.service';

@ApiTags('seller')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('seller')
export class SellerController {
  constructor(private readonly seller: SellerService) {}

  @Roles('customer')
  @Post('register')
  register(@CurrentUser() user: AuthUser, @Body() dto: RegisterSellerDto) {
    return this.seller.register(user.id, dto);
  }

  // Deliberately NOT behind SellerGuard: an applicant is still a 'customer' (and may be pending/locked),
  // and must be able to see the status of their own shop. Ownership = lookup by the token's user id.
  @Get('profile')
  profile(@CurrentUser() user: AuthUser) {
    return this.seller.getProfile(user.id);
  }

  @Patch('profile')
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateShopDto) {
    return this.seller.updateProfile(user.id, dto);
  }
}
