import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole, UserStatus } from '@industriallink/contracts';
import { IsBoolean, IsEmail, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class AdminCreateUserDto {
  @ApiProperty({ example: 'editor@inlink.vn' })
  @IsEmail()
  email!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  password!: string;

  @ApiProperty({ example: 'Biên tập viên' })
  @IsString()
  @MinLength(2)
  displayName!: string;

  @ApiProperty({ enum: UserRole })
  @IsEnum(UserRole)
  role!: UserRole;
}

export class AdminUpdateUserDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  displayName?: string;

  @ApiPropertyOptional({ example: 'user@inlink.vn' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({ enum: UserStatus })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @ApiPropertyOptional({ minLength: 8 })
  @IsOptional()
  @IsString()
  @MinLength(8)
  password?: string;

  @ApiPropertyOptional({ description: 'Phòng ban. Bỏ trống thì xóa.' })
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional({ description: 'Lý do / ghi chú nội bộ lưu vào Audit Log' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class AdminDeleteUserDto {
  @ApiPropertyOptional({ description: 'Lý do xoá tài khoản (lưu vào Audit Log)' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class AdminSystemResetDto {
  @ApiProperty({ example: 'RESET INLINK' })
  @IsString()
  confirmPhrase!: string;

  @ApiProperty({ description: 'Mật khẩu hiện tại của SuperAdmin đang thực hiện' })
  @IsString()
  @MinLength(1)
  password!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  keepEditors?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  keepSalesStaff?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  clearAnalyticsAndAudit?: boolean;
}
