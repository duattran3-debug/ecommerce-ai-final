import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUrl, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { sanitizeText } from '../../../common/utils/sanitize';

export const PRODUCT_STATUSES = ['draft', 'active', 'hidden'] as const;
export type ProductStatusValue = (typeof PRODUCT_STATUSES)[number];

export const MAX_PRICE = 1_000_000_000; // 1 billion VND, well inside int4
export const MAX_STOCK = 1_000_000;
export const MAX_IMAGES = 10;

export class ProductImageDto {
  @ApiProperty({ example: 'https://picsum.photos/seed/vot/600/600' })
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }) @MaxLength(1000)
  url!: string;

  @ApiPropertyOptional({ description: 'Defaults to the position in the array' })
  @IsOptional() @IsInt() @Min(0) @Max(1000)
  sortOrder?: number;
}

export class CreateProductDto {
  @ApiProperty({ example: 'Vợt cầu lông Yonex Astrox 77 Pro' })
  @Transform(sanitizeText) @IsString() @MinLength(1) @MaxLength(200)
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional() @Transform(sanitizeText) @IsString() @MaxLength(5000)
  description?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'Yonex' })
  @IsOptional() @Transform(sanitizeText) @IsString() @MaxLength(100)
  brand?: string | null;

  @ApiProperty({ example: 2850000, description: 'VND, integer' })
  @IsInt() @Min(0) @Max(MAX_PRICE)
  price!: number;

  @ApiProperty({ example: 20 })
  @IsInt() @Min(0) @Max(MAX_STOCK)
  stockQty!: number;

  @ApiProperty()
  @IsUUID()
  categoryId!: string;

  @ApiPropertyOptional({ enum: PRODUCT_STATUSES, default: 'active' })
  @IsOptional() @IsIn(PRODUCT_STATUSES)
  status?: ProductStatusValue;

  @ApiPropertyOptional({ type: [ProductImageDto], description: `Max ${MAX_IMAGES}. On PATCH the whole set is replaced.` })
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_IMAGES) @ValidateNested({ each: true }) @Type(() => ProductImageDto)
  images?: ProductImageDto[];
}

// sellerId / slug / ratingAvg / deletedAt are not here: whitelist rejects them (no mass assignment).
export class UpdateProductDto extends PartialType(CreateProductDto) {}

export class ListMyProductsQuery extends PaginationDto {
  @ApiPropertyOptional({ enum: PRODUCT_STATUSES })
  @IsOptional() @IsIn(PRODUCT_STATUSES)
  status?: ProductStatusValue;

  @ApiPropertyOptional({ description: 'Name contains (case-insensitive)' })
  @IsOptional() @IsString() @MaxLength(100)
  q?: string;
}
