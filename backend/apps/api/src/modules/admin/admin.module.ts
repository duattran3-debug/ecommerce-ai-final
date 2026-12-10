import { Module } from '@nestjs/common';
import { AdminAuditService } from './admin-audit.service';
import { AdminSellersService } from './admin-sellers.service';
import { AdminUsersService } from './admin-users.service';
import { AdminController } from './admin.controller';

@Module({
  controllers: [AdminController],
  providers: [AdminSellersService, AdminUsersService, AdminAuditService],
})
export class AdminModule {}
