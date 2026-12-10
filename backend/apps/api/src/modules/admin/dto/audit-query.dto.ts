import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class ListAuditLogsQuery extends PaginationDto {
  @ApiPropertyOptional({ enum: ['user', 'ai'] })
  @IsOptional()
  @IsIn(['user', 'ai'])
  actorType?: 'user' | 'ai';

  @ApiPropertyOptional({ example: 'seller_order' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  entity?: string;

  @ApiPropertyOptional({
    description: 'ISO date/time, inclusive',
    example: '2026-12-01',
  })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({
    description:
      'ISO date/time, inclusive. A bare date means the START of that day',
    example: '2026-12-31T23:59:59Z',
  })
  @IsOptional()
  @IsISO8601()
  to?: string;
}
