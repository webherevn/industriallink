import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JobModerationStatus, JobStatus, UserRole } from '@industriallink/contracts';
import { CorrelationId } from '../../../shared/common/correlation-id.decorator';
import { CurrentUser } from '../../../shared/security/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/security/jwt-auth.guard';
import { Roles } from '../../../shared/security/roles.decorator';
import { RolesGuard } from '../../../shared/security/roles.guard';
import type { AuthenticatedUser } from '../../../shared/security/security.types';
import { AdminJobsService } from './admin-jobs.service';
import { AdminQuickPostService } from './admin-quick-post.service';
import {
  AdminQuickPostJobDto,
  AdminQuickPostParseDto,
} from './dto/admin-quick-post.dto';
import {
  AdminBulkJobActionDto,
  AdminExtendJobDto,
  AdminJobActionDto,
  AdminUpdateJobDto,
} from './dto/admin-job-action.dto';

@ApiTags('Admin Jobs')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SuperAdmin)
@Controller('admin/jobs')
export class AdminJobsController {
  constructor(
    private readonly adminJobs: AdminJobsService,
    private readonly quickPost: AdminQuickPostService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách mọi tin tuyển dụng (SuperAdmin)' })
  @ApiQuery({ name: 'status', required: false, enum: JobStatus })
  @ApiQuery({ name: 'moderationStatus', required: false, enum: JobModerationStatus })
  @ApiQuery({ name: 'companyId', required: false })
  @ApiQuery({ name: 'jobTrack', required: false, enum: ['sales', 'technical'] })
  @ApiQuery({ name: 'sort', required: false, enum: ['newest', 'risk_desc', 'applicants_desc', 'applicants_asc'] })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  list(
    @Query('status') status?: JobStatus,
    @Query('moderationStatus') moderationStatus?: JobModerationStatus,
    @Query('companyId') companyId?: string,
    @Query('jobTrack') jobTrack?: 'sales' | 'technical',
    @Query('sort') sort?: 'newest' | 'risk_desc' | 'applicants_desc' | 'applicants_asc',
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedPage = page ? Number(page) : undefined;
    const parsedLimit = limit ? Number(limit) : undefined;
    return this.adminJobs.list({
      status,
      moderationStatus,
      companyId: companyId || undefined,
      jobTrack: jobTrack === 'sales' || jobTrack === 'technical' ? jobTrack : undefined,
      sort,
      q: q || undefined,
      page: parsedPage !== undefined && Number.isFinite(parsedPage) && parsedPage > 0 ? Math.floor(parsedPage) : undefined,
      limit: parsedLimit !== undefined && Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.floor(parsedLimit) : undefined,
    });
  }

  @Post('quick-post/parse')
  @ApiOperation({ summary: 'AI phân tích bài tuyển dụng Facebook & tự lọc SĐT/Email (SuperAdmin)' })
  parseQuickPost(@Body() dto: AdminQuickPostParseDto) {
    return this.quickPost.parseFacebookPost(dto);
  }

  @Post('quick-post')
  @ApiOperation({ summary: 'Đăng tin hộ nhanh cho doanh nghiệp (tạo nhanh công ty + đăng tin ngay)' })
  createQuickPost(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AdminQuickPostJobDto,
    @CorrelationId() correlationId: string,
  ) {
    return this.quickPost.createQuickPost(user, dto, correlationId);
  }

  @Post('bulk-action')
  @ApiOperation({ summary: 'Thao tác hàng loạt (ẩn / hiện / đóng / đẩy duyệt / xoá mềm) nhiều tin' })
  bulkAct(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AdminBulkJobActionDto,
    @CorrelationId() correlationId: string,
  ) {
    return this.adminJobs.bulkAct(user, dto.jobIds, dto.action, correlationId, dto.note);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Xem nhanh chi tiết tin tuyển dụng (SuperAdmin)' })
  detail(@Param('id') id: string) {
    return this.adminJobs.getDetail(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Sửa nhanh nội dung tin tuyển dụng thay NTD (ghi Audit Log)' })
  quickEdit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AdminUpdateJobDto,
    @CorrelationId() correlationId: string,
  ) {
    return this.adminJobs.quickEdit(user, id, dto, correlationId);
  }

  @Post(':id/boost')
  @ApiOperation({ summary: 'Đẩy Top hoặc cộng thêm ngày hiển thị cho tin (SuperAdmin)' })
  boostOrExtend(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AdminExtendJobDto,
    @CorrelationId() correlationId: string,
  ) {
    return this.adminJobs.boostOrExtend(user, id, dto, correlationId);
  }

  @Post(':id/action')
  @ApiOperation({ summary: 'Ẩn / hiện / đóng / đẩy lại hàng đợi kiểm duyệt / xoá mềm' })
  act(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AdminJobActionDto,
    @CorrelationId() correlationId: string,
  ) {
    return this.adminJobs.act(user, id, dto.action, correlationId, dto.note);
  }
}
