import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterSellerDto {
  @ApiProperty({ example: 'Cầu Lông Hà Nội Store' })
  @IsString() @MinLength(2) @MaxLength(100)
  shopName!: string;

  @ApiPropertyOptional({ example: 'Chuyên đồ cầu lông chính hãng' })
  @IsOptional() @IsString() @MaxLength(1000)
  description?: string;

  @ApiProperty({ example: 'Hà Nội', description: 'Used by the AI assistant to filter products by location' })
  @IsString() @MinLength(1) @MaxLength(100)
  province!: string;
}
