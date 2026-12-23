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

/**
 * Cổng CRM cho đội Sales / CSKH theo dõi ứng viên nộp vào đúng các công ty mình phụ trách
 * (SalesManager & SuperAdmin xem toàn đội).
 */
@ApiTags('CRM Applications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.Sales, UserRole.SalesManager, UserRole.SuperAdmin)
@Controller('crm/applications')
export class CrmApplicationsController {
  constructor(private readonly adminApps: AdminApplicationsService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách hồ sơ ứng tuyển vào các công ty CRM phụ trách' })
  @ApiQuery({ name: 'status', required: false, enum: ApplicationStatus })
  @ApiQuery({ name: 'sla', required: false, enum: ['all', 'pending', 'overdue_24h', 'overdue_72h'] })
  @ApiQuery({ name: 'companyId', required: false })
  @ApiQuery({ name: 'jobId', required: false })
  @ApiQuery({ name: 'days', required: false })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('status') status?: ApplicationStatus,
    @Query('sla') sla?: string,
    @Query('companyId') companyId?: string,
    @Query('jobId') jobId?: string,
    @Query('days') days?: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const allowed = await this.adminApps.resolveAllowedCompanyIds(user);
    const parsedDays = days ? Number(days) : undefined;
    const parsedPage = page ? Number(page) : undefined;
    const parsedLimit = limit ? Number(limit) : undefined;
    return this.adminApps.list(
      {
        status,
        sla:
          sla && SLA_FILTERS.has(sla as AdminApplicationSlaFilter)
            ? (sla as AdminApplicationSlaFilter)
            : undefined,
        companyId: companyId || undefined,
        jobId: jobId || undefined,
        days:
          parsedDays !== undefined && Number.isFinite(parsedDays) && parsedDays > 0
            ? Math.floor(parsedDays)
            : undefined,
        q: q || undefined,
        page:
          parsedPage !== undefined && Number.isFinite(parsedPage) && parsedPage > 0
            ? Math.floor(parsedPage)
            : undefined,
        limit:
          parsedLimit !== undefined && Number.isFinite(parsedLimit) && parsedLimit > 0
            ? Math.floor(parsedLimit)
            : undefined,
      },
      allowed,
    );
  }

  @Get('sla-report')
  @ApiOperation({ summary: 'Báo cáo tốc độ phản hồi NTD cho các công ty CRM phụ trách' })
  @ApiQuery({ name: 'days', required: false })
  async slaReport(
    @CurrentUser() user: AuthenticatedUser,
    @Query('days') days?: string,
  ) {
    const allowed = await this.adminApps.resolveAllowedCompanyIds(user);
    const parsedDays = days ? Number(days) : 30;
    return this.adminApps.getSlaReport(
      Number.isFinite(parsedDays) && parsedDays > 0 ? Math.floor(parsedDays) : 30,
      allowed,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết hồ sơ ứng tuyển (trong phạm vi công ty phụ trách)' })
  async detail(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const allowed = await this.adminApps.resolveAllowedCompanyIds(user);
    return this.adminApps.getDetail(id, allowed);
  }

  @Post(':id/remind')
  @ApiOperation({ summary: 'Gửi nhắc NTD duyệt hồ sơ ứng viên (CRM Sales/CSKH)' })
  async remind(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AdminRemindRecruiterDto,
    @CorrelationId() correlationId: string,
  ) {
    const allowed = await this.adminApps.resolveAllowedCompanyIds(user);
    return this.adminApps.remindRecruiter(user, id, dto, correlationId, allowed);
  }

  @Post(':id/note')
  @ApiOperation({ summary: 'Thêm ghi chú chăm sóc CSKH nội bộ (CRM Sales/CSKH)' })
  async addNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AdminApplicationNoteDto,
    @CorrelationId() correlationId: string,
  ) {
    const allowed = await this.adminApps.resolveAllowedCompanyIds(user);
    return this.adminApps.addCskhNote(user, id, dto.note, correlationId, allowed);
  }

  @Post('companies/:companyId/remind')
  @ApiOperation({ summary: 'Gửi nhắc tổng hợp CV chưa xử lý cho 1 công ty phụ trách' })
  async remindCompany(
    @CurrentUser() user: AuthenticatedUser,
    @Param('companyId') companyId: string,
    @Body() dto: AdminRemindRecruiterDto,
    @CorrelationId() correlationId: string,
  ) {
    const allowed = await this.adminApps.resolveAllowedCompanyIds(user);
    return this.adminApps.remindCompanyBacklog(user, companyId, dto, correlationId, allowed);
  }
}
