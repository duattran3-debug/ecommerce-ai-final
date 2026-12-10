import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { SELLER_STATUSES } from '../seller-status';

export class ListSellersQuery extends PaginationDto {
  @ApiPropertyOptional({ enum: SELLER_STATUSES })
  @IsOptional() @IsIn(SELLER_STATUSES)
  status?: 'pending' | 'active' | 'locked';
}

export class ListUsersQuery extends PaginationDto {
  @ApiPropertyOptional({ enum: ['customer', 'seller', 'admin'] })
  @IsOptional() @IsIn(['customer', 'seller', 'admin'])
  role?: 'customer' | 'seller' | 'admin';

  @ApiPropertyOptional({ enum: ['active', 'locked'] })
  @IsOptional() @IsIn(['active', 'locked'])
  status?: 'active' | 'locked';

  @ApiPropertyOptional({ description: 'Search by email (contains, case-insensitive)' })
  @IsOptional() @IsString() @MaxLength(100)
  q?: string;
}
