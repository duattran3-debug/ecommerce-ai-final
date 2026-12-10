import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { AuthUser } from '../../common/types/auth.types';
import { AdminAuditService } from './admin-audit.service';
import { AdminSellersService } from './admin-sellers.service';
import { AdminUsersService } from './admin-users.service';
import { ListAuditLogsQuery } from './dto/audit-query.dto';
import { ListSellersQuery, ListUsersQuery } from './dto/admin-queries.dto';
import {
  UpdateSellerStatusDto,
  UpdateUserStatusDto,
} from './dto/update-status.dto';

@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly sellers: AdminSellersService,
    private readonly users: AdminUsersService,
    private readonly audit: AdminAuditService,
  ) {}

  @Get('audit-logs')
  listAuditLogs(@Query() q: ListAuditLogsQuery) {
    return this.audit.list(q);
  }

  @Get('sellers')
  listSellers(@Query() q: ListSellersQuery) {
    return this.sellers.list(q);
  }

  @Patch('sellers/:id/status')
  changeSellerStatus(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSellerStatusDto,
  ) {
    return this.sellers.changeStatus(admin.id, id, dto.status);
  }

  @Get('users')
  listUsers(@Query() q: ListUsersQuery) {
    return this.users.list(q);
  }

  @Patch('users/:id/status')
  changeUserStatus(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
  ) {
    return this.users.changeStatus(admin.id, id, dto.status);
  }
}
