import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  ApplicationStatus,
  UserRole,
  type AdminApplicationSlaFilter,
} from '@industriallink/contracts';
import { CorrelationId } from '../../../shared/common/correlation-id.decorator';
import { CurrentUser } from '../../../shared/security/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/security/jwt-auth.guard';
import { Roles } from '../../../shared/security/roles.decorator';
import { RolesGuard } from '../../../shared/security/roles.guard';
import type { AuthenticatedUser } from '../../../shared/security/security.types';
import { AdminApplicationsService } from './admin-applications.service';
import {
  AdminApplicationNoteDto,
  AdminRemindRecruiterDto,
} from './dto/admin-application-action.dto';

const SLA_FILTERS = new Set<AdminApplicationSlaFilter>([
  'all',
  'pending',
  'overdue_24h',
  'overdue_72h',
]);

@ApiTags('Admin Applications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SuperAdmin)
@Controller('admin/applications')
export class AdminApplicationsController {
  constructor(private readonly adminApps: AdminApplicationsService) {}

  @Get()
  @ApiOperation({ summary: 'Theo dõi toàn bộ hồ sơ ứng viên nộp vào các NTD (SuperAdmin / CSKH)' })
  @ApiQuery({ name: 'status', required: false, enum: ApplicationStatus })
  @ApiQuery({ name: 'sla', required: false, enum: ['all', 'pending', 'overdue_24h', 'overdue_72h'] })
  @ApiQuery({ name: 'companyId', required: false })
  @ApiQuery({ name: 'jobId', required: false })
  @ApiQuery({ name: 'days', required: false })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  list(
    @Query('status') status?: ApplicationStatus,
    @Query('sla') sla?: string,
    @Query('companyId') companyId?: string,
    @Query('jobId') jobId?: string,
    @Query('days') days?: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedDays = days ? Number(days) : undefined;
    const parsedPage = page ? Number(page) : undefined;
    const parsedLimit = limit ? Number(limit) : undefined;
    return this.adminApps.list({
      status,
      sla: sla && SLA_FILTERS.has(sla as AdminApplicationSlaFilter)
        ? (sla as AdminApplicationSlaFilter)
        : undefined,
      companyId: companyId || undefined,
      jobId: jobId || undefined,
      days: parsedDays !== undefined && Number.isFinite(parsedDays) && parsedDays > 0 ? Math.floor(parsedDays) : undefined,
      q: q || undefined,
      page: parsedPage !== undefined && Number.isFinite(parsedPage) && parsedPage > 0 ? Math.floor(parsedPage) : undefined,
      limit: parsedLimit !== undefined && Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.floor(parsedLimit) : undefined,
    });
  }

  @Get('sla-report')
  @ApiOperation({ summary: 'Báo cáo tốc độ phản hồi NTD & cảnh báo công ty trả phí bỏ quên CV' })
  @ApiQuery({ name: 'days', required: false })
  slaReport(@Query('days') days?: string) {
    const parsedDays = days ? Number(days) : 30;
    return this.adminApps.getSlaReport(
      Number.isFinite(parsedDays) && parsedDays > 0 ? Math.floor(parsedDays) : 30,
    );
  }

  @Post('auto-sla-remind')
  @ApiOperation({ summary: 'Chạy quét & gửi nhắc tổng hợp tự động cho các NTD có CV quá 24h chưa duyệt' })
  runAutoSla(
    @CurrentUser() user: AuthenticatedUser,
    @CorrelationId() correlationId: string,
  ) {
    return this.adminApps.runAutoSlaReminders(user, correlationId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết hồ sơ ứng tuyển, liên hệ NTD & nhật ký CSKH' })
  detail(@Param('id') id: string) {
    return this.adminApps.getDetail(id);
  }

  @Post(':id/remind')
  @ApiOperation({ summary: 'Gửi nhắc NTD xem & xử lý hồ sơ ứng viên (Email + Thông báo in-app)' })
  remind(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AdminRemindRecruiterDto,
    @CorrelationId() correlationId: string,
  ) {
    return this.adminApps.remindRecruiter(user, id, dto, correlationId);
  }

  @Post(':id/note')
  @ApiOperation({ summary: 'Thêm ghi chú chăm sóc CSKH nội bộ cho hồ sơ ứng tuyển' })
  addNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AdminApplicationNoteDto,
    @CorrelationId() correlationId: string,
  ) {
    return this.adminApps.addCskhNote(user, id, dto.note, correlationId);
  }

  @Post('companies/:companyId/remind')
  @ApiOperation({ summary: 'Gửi nhắc tổng hợp toàn bộ CV chưa xử lý cho một công ty' })
  remindCompany(
    @CurrentUser() user: AuthenticatedUser,
    @Param('companyId') companyId: string,
    @Body() dto: AdminRemindRecruiterDto,
    @CorrelationId() correlationId: string,
  ) {
    return this.adminApps.remindCompanyBacklog(user, companyId, dto, correlationId);
  }
}
