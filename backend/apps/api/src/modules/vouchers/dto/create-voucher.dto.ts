import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { sanitizeText } from '../../../common/utils/sanitize';

export class CreateVoucherDto {
  @ApiProperty()
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toUpperCase() : value)
  @IsString() @MinLength(3) @MaxLength(32)
  code!: string;

  @ApiProperty()
  @Transform(sanitizeText)
  @IsString() @MinLength(2) @MaxLength(100)
  name!: string;

  @ApiProperty({ enum: ['fixed', 'percent'] })
  @IsIn(['fixed', 'percent'])
  type!: 'fixed' | 'percent';

  @ApiProperty()
  @IsInt() @Min(1) @Max(100_000_000)
  value!: number;

  @ApiPropertyOptional()
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000_000)
  minSubtotal?: number;

  @ApiPropertyOptional()
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000)
  maxDiscount?: number;

  @ApiPropertyOptional()
  @IsOptional() @IsInt() @Min(1) @Max(10_000_000)
  usageLimit?: number;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional() @IsString()
  validUntil?: string;
}
