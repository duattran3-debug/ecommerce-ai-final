import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ example: 'Cầu lông', description: 'slug is generated from the name' })
  @IsString() @MinLength(1) @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({ description: 'Parent category id. Only 2 levels are allowed (parent must be top-level).' })
  @IsOptional() @IsUUID()
  parentId?: string;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional({ description: 'Renaming does NOT change the slug (URLs stay stable)' })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ nullable: true, description: 'null = move to top level' })
  @IsOptional() @IsUUID()
  parentId?: string | null;
}
