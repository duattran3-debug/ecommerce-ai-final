import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { sanitizeText } from '../../../common/utils/sanitize';
import { SELLER_ORDER_STATUSES } from '../order-state';
import type { SellerOrderStatus } from '../orders.types';

export class ListSellerOrdersQuery extends PaginationDto {
  @ApiPropertyOptional({ enum: SELLER_ORDER_STATUSES })
  @IsOptional()
  @IsIn(SELLER_ORDER_STATUSES)
  status?: SellerOrderStatus;
}

export class UpdateSellerOrderStatusDto {
  @ApiProperty({ enum: SELLER_ORDER_STATUSES })
  @IsIn(SELLER_ORDER_STATUSES)
  status!: SellerOrderStatus;

  @ApiPropertyOptional({ description: 'Required when status = cancelled' })
  @IsOptional()
  @Transform(sanitizeText)
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class CancelOrderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(sanitizeText)
  @IsString()
  @MaxLength(500)
  reason?: string;
}
