import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@industriallink/contracts';
import { CurrentUser } from '../../shared/security/current-user.decorator';
import { JwtAuthGuard } from '../../shared/security/jwt-auth.guard';
import { Roles } from '../../shared/security/roles.decorator';
import { RolesGuard } from '../../shared/security/roles.guard';
import type { AuthenticatedUser } from '../../shared/security/security.types';
import { AdminUsersService } from './admin-users.service';
import {
  AdminBulkUserActionDto,
  AdminCreateUserDto,
  AdminDeleteUserDto,
  AdminSystemResetDto,
  AdminUpdateUserDto,
  AdminUserNoteDto,
} from './dto/admin-user.dto';

@ApiTags('Admin Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SuperAdmin)
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách người dùng (Superadmin)' })
  list() {
    return this.users.listUsers();
  }

  @Get('system-reset/preview')
  @ApiOperation({ summary: 'Xem trước số lượng dữ liệu sẽ xoá khi Reset Go-Live (Superadmin)' })
  previewSystemReset(@CurrentUser() user: AuthenticatedUser) {
    return this.users.previewSystemReset(user);
  }

  @Post('system-reset')
  @ApiOperation({ summary: 'Thực thi Reset dữ liệu Go-Live về trạng thái sạch ban đầu (Superadmin)' })
  executeSystemReset(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AdminSystemResetDto,
  ) {
    return this.users.executeSystemReset(user, dto);
  }

  @Post()
  @ApiOperation({ summary: 'Tạo tài khoản + phân quyền' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: AdminCreateUserDto) {
    return this.users.createUser(user, dto);
  }

  @Post('bulk-action')
  @ApiOperation({ summary: 'Thao tác hàng loạt: khoá / mở khoá / xoá mềm (Superadmin)' })
  bulkAction(@CurrentUser() user: AuthenticatedUser, @Body() dto: AdminBulkUserActionDto) {
    return this.users.bulkAction(user, dto.userIds, dto.action, dto.note);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết hồ sơ tài khoản (Superadmin)' })
  detail(@Param('id') id: string) {
    return this.users.getUserDetail(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Sửa thông tin / quyền / trạng thái / mật khẩu' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AdminUpdateUserDto,
  ) {
    return this.users.updateUser(user, id, dto);
  }

  @Post(':id/revoke-sessions')
  @ApiOperation({ summary: 'Đăng xuất cưỡng bức mọi thiết bị (Superadmin)' })
  revokeSessions(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto?: AdminUserNoteDto,
  ) {
    return this.users.revokeSessions(user, id, dto?.note);
  }

  @Post(':id/disable-mfa')
  @ApiOperation({ summary: 'Tắt bảo mật MFA khẩn cấp cho tài khoản (Superadmin)' })
  disableMfa(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto?: AdminUserNoteDto,
  ) {
    return this.users.disableMfa(user, id, dto?.note);
  }

  @Post(':id/verify')
  @ApiOperation({ summary: 'Xác minh & kích hoạt nhanh tài khoản (Superadmin)' })
  verify(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto?: AdminUserNoteDto,
  ) {
    return this.users.verifyUser(user, id, dto?.note);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Xoá mềm tài khoản rác / test (Superadmin)' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto?: AdminDeleteUserDto,
  ) {
    return this.users.deleteUser(user, id, dto?.note);
  }
}
