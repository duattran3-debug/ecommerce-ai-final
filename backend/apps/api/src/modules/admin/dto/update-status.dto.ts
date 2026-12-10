import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { SELLER_STATUSES } from '../seller-status';

export class UpdateSellerStatusDto {
  @ApiProperty({ enum: SELLER_STATUSES, description: 'pending->active, active<->locked only (else 409)' })
  @IsIn(SELLER_STATUSES)
  status!: 'pending' | 'active' | 'locked';
}

export class UpdateUserStatusDto {
  @ApiProperty({ enum: ['active', 'locked'] })
  @IsIn(['active', 'locked'])
  status!: 'active' | 'locked';
}
