import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentSeller } from '../../common/decorators/current-seller.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { SellerGuard } from '../../common/guards/seller.guard';
import type { SellerContext } from '../../common/types/seller.types';
import { AdminDashboardService } from './admin-dashboard.service';
import { DashboardQuery } from './dto/dashboard-query.dto';
import { SellerDashboardService } from './seller-dashboard.service';

@ApiTags('dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SellerGuard)
@Controller('seller/dashboard')
export class SellerDashboardController {
  constructor(private readonly dashboard: SellerDashboardService) {}

  @Get()
  get(@CurrentSeller() shop: SellerContext, @Query() q: DashboardQuery) {
    return this.dashboard.get(shop, q.range);
  }
}

@ApiTags('dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('admin/dashboard')
export class AdminDashboardController {
  constructor(private readonly dashboard: AdminDashboardService) {}

  @Get()
  get(@Query() q: DashboardQuery) {
    return this.dashboard.get(q.range);
  }
}
