import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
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

  @ApiPropertyOptional({ description: 'Required when status = shipping' })
  @IsOptional()
  @Transform(sanitizeText)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  carrier?: string;

  @ApiPropertyOptional({ description: 'Required when status = shipping' })
  @IsOptional()
  @Transform(sanitizeText)
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  trackingNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(sanitizeText)
  @IsString()
  @MaxLength(500)
  trackingUrl?: string;
}

export class CancelOrderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(sanitizeText)
  @IsString()
  @MaxLength(500)
  reason?: string;
}
