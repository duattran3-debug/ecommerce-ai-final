import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { PRODUCT_SORTS } from '../product-search.query';
import type { ProductSearchFilters, ProductSort } from '../product-search.query';

const toBool = ({ value }: { value: unknown }): unknown =>
  value === 'true' || value === true ? true : value === 'false' || value === false ? false : value;

export class SearchProductsQuery extends PaginationDto implements ProductSearchFilters {
  @ApiPropertyOptional({ example: 'vợt cầu lông', description: 'Accent-insensitive; every word must match' })
  @IsOptional() @IsString() @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ description: 'Category id or slug (includes child categories)', example: 'cau-long' })
  @IsOptional() @IsString() @MaxLength(100)
  category?: string;

  @ApiPropertyOptional({ description: 'Brand, or comma-separated brands', example: 'Yonex,Lining' })
  @IsOptional() @IsString() @MaxLength(200)
  brand?: string;

  @ApiPropertyOptional({ example: 500000 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  minPrice?: number;

  @ApiPropertyOptional({ example: 2000000 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional()
  @IsOptional() @IsUUID()
  sellerId?: string;

  @ApiPropertyOptional({ example: 'Hà Nội' })
  @IsOptional() @IsString() @MaxLength(100)
  province?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 5 })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(5)
  minRating?: number;

  @ApiPropertyOptional({ description: 'true = only products in stock' })
  @IsOptional() @Transform(toBool) @IsBoolean()
  inStock?: boolean;

  @ApiPropertyOptional({ enum: PRODUCT_SORTS, default: 'newest' })
  @IsOptional() @IsIn(PRODUCT_SORTS)
  sort?: ProductSort;
}
