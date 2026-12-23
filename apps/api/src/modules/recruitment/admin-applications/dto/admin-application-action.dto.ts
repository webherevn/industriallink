import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class AdminRemindRecruiterDto {
  @ApiPropertyOptional({ description: 'Lời nhắn bổ sung từ đội CSKH inlink' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  message?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  sendEmail?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  sendInApp?: boolean;
}

export class AdminApplicationNoteDto {
  @ApiProperty({ description: 'Ghi chú chăm sóc CSKH nội bộ (chỉ SuperAdmin thấy)' })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  note!: string;
}
