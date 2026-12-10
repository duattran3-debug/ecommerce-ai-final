import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

// email / role / status are deliberately NOT here: whitelist rejects them (no mass assignment).
export class UpdateMeDto {
  @ApiPropertyOptional({ example: 'Nguyễn Văn A' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  fullName?: string;

  @ApiPropertyOptional({ example: '0901234567', nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9+\-\s]{8,15}$/, {
    message: 'phone must be 8-15 digits (may include + - and spaces)',
  })
  phone?: string | null;
}
