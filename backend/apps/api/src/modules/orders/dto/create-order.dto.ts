import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

// Only these two fields: items, prices and totals always come from the DB (design 7.1).
export class CreateOrderDto {
  @ApiProperty()
  @IsUUID()
  addressId!: string;

  @ApiProperty({ enum: ['cod', 'mock_gateway', 'momo'] })
  @IsIn(['cod', 'mock_gateway', 'momo'])
  paymentMethod!: 'cod' | 'mock_gateway' | 'momo';

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toUpperCase() : value)
  @IsString() @MinLength(3) @MaxLength(32)
  voucherCode?: string;
}
