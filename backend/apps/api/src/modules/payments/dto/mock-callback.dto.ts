import { ApiProperty } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class MockCallbackDto {
  @ApiProperty({
    description: 'Gateway transaction id; also the idempotency key',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  transactionRef!: string;

  @ApiProperty({ description: 'VND, must equal the order grand total' })
  @IsInt()
  @Min(0)
  amount!: number;

  @ApiProperty({ enum: ['success', 'failed'] })
  @IsIn(['success', 'failed'])
  result!: 'success' | 'failed';
}
