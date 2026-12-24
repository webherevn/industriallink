import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import type { CreateJobRequest } from '@industriallink/contracts';

export class AdminQuickPostParseDto {
  @ApiProperty({ description: 'Nội dung bài tuyển dụng copy từ Facebook / nguồn khác' })
  @IsString()
  @MinLength(20)
  @MaxLength(30000)
  text!: string;

  @ApiProperty({ enum: ['sales', 'technical'] })
  @IsIn(['sales', 'technical'])
  track!: 'sales' | 'technical';
}

export class AdminQuickPostNewCompanyDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  industry?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  contactPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  contactEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  hrName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  sourceNote?: string;
}

export class AdminQuickPostJobDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  companyId?: string;

  @ApiPropertyOptional({ type: AdminQuickPostNewCompanyDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AdminQuickPostNewCompanyDto)
  newCompany?: AdminQuickPostNewCompanyDto;

  @ApiProperty({ enum: ['sales', 'technical'] })
  @IsIn(['sales', 'technical'])
  jobTrack!: 'sales' | 'technical';

  @ApiProperty({ description: 'Payload CreateJobRequest từ form JD' })
  @IsObject()
  job!: CreateJobRequest;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  publishImmediately?: boolean;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @IsInt()
  @Min(3)
  @Max(90)
  deadlineDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  sourceNote?: string;
}
