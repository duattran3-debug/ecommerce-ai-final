import { Module } from '@nestjs/common';
import { AdminDashboardService } from './admin-dashboard.service';
import {
  AdminDashboardController,
  SellerDashboardController,
} from './dashboard.controller';
import { SellerDashboardService } from './seller-dashboard.service';

@Module({
  controllers: [SellerDashboardController, AdminDashboardController],
  providers: [SellerDashboardService, AdminDashboardService],
})
export class DashboardModule {}
