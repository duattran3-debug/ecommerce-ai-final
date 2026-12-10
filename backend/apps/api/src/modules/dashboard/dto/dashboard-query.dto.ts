import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { DASHBOARD_RANGES, DEFAULT_RANGE } from '../dashboard.range';
import type { DashboardRange } from '../dashboard.range';

export class DashboardQuery {
  @ApiPropertyOptional({
    enum: DASHBOARD_RANGES,
    default: DEFAULT_RANGE,
    description: 'Last N Vietnam days including today',
  })
  @IsOptional()
  @IsIn(DASHBOARD_RANGES)
  range: DashboardRange = DEFAULT_RANGE;
}
