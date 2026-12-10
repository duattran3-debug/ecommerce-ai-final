import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsUUID } from 'class-validator';

// Only these two fields: items, prices and totals always come from the DB (design 7.1).
export class CreateOrderDto {
  @ApiProperty()
  @IsUUID()
  addressId!: string;

  @ApiProperty({ enum: ['cod', 'mock_gateway', 'momo'] })
  @IsIn(['cod', 'mock_gateway', 'momo'])
  paymentMethod!: 'cod' | 'mock_gateway' | 'momo';
}
