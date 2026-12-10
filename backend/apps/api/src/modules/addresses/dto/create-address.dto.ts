import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateAddressDto {
  @ApiProperty({ example: 'Phạm Minh Khôi' })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  receiverName!: string;

  @ApiProperty({ example: '0901234567' })
  @IsString()
  @Matches(/^[0-9+\-\s]{8,15}$/, {
    message: 'phone must be 8-15 digits (may include + - and spaces)',
  })
  phone!: string;

  @ApiProperty({ example: '12 Đường Số 1' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  line1!: string;

  @ApiProperty({ example: 'Dịch Vọng' })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  ward!: string;

  @ApiProperty({ example: 'Cầu Giấy' })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  district!: string;

  @ApiProperty({ example: 'Hà Nội' })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  city!: string;

  @ApiPropertyOptional({
    description: 'The first address is always the default.',
  })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
