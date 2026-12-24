import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CompanyStatus, UserRole, type AdminCompanyListQuery } from '@industriallink/contracts';
import { CorrelationId } from '../../shared/common/correlation-id.decorator';
import { CurrentUser } from '../../shared/security/current-user.decorator';
import { JwtAuthGuard } from '../../shared/security/jwt-auth.guard';
import { Roles } from '../../shared/security/roles.decorator';
import { RolesGuard } from '../../shared/security/roles.guard';
import type { AuthenticatedUser } from '../../shared/security/security.types';
import { AdminCompaniesService } from './admin-companies.service';
import { ReviewCompanyVerificationDto } from './dto/review-company-verification.dto';
import {
  AdminBulkCompanyActionDto,
  AdminHandoverCompanyDto,
  DeleteAdminCompanyDto,
  UpdateAdminCompanyDto,
} from './dto/update-admin-company.dto';

@ApiTags('Admin Companies')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SuperAdmin)
@Controller('admin/companies')
export class AdminCompaniesController {
  constructor(private readonly adminCompanies: AdminCompaniesService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách công ty (SuperAdmin)' })
  @ApiQuery({ name: 'status', required: false, enum: CompanyStatus })
  @ApiQuery({ name: 'verification', required: false, enum: ['verified', 'unverified', 'missing_tax'] })
  @ApiQuery({ name: 'planFilter', required: false, enum: ['paid', 'free', 'sourcing'] })
  @ApiQuery({ name: 'ownership', required: false, enum: ['unclaimed', 'claimed'] })
  @ApiQuery({ name: 'sort', required: false, enum: ['newest', 'trust_desc', 'trust_asc', 'jobs_desc'] })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  list(
    @Query('status') status?: CompanyStatus,
    @Query('verification') verification?: AdminCompanyListQuery['verification'],
    @Query('planFilter') planFilter?: AdminCompanyListQuery['planFilter'],
    @Query('ownership') ownership?: AdminCompanyListQuery['ownership'],
    @Query('sort') sort?: AdminCompanyListQuery['sort'],
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedPage = page ? Number(page) : undefined;
    const parsedLimit = limit ? Number(limit) : undefined;
    return this.adminCompanies.list({
      status,
      verification,
      planFilter,
      ownership,
      sort,
      q: q || undefined,
      page: parsedPage !== undefined && Number.isFinite(parsedPage) && parsedPage > 0 ? Math.floor(parsedPage) : undefined,
      limit: parsedLimit !== undefined && Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.floor(parsedLimit) : undefined,
    });
  }

  @Get('verification')
  @ApiOperation({ summary: 'Hàng đợi xác minh NTD' })
  @ApiQuery({ name: 'status', required: false, enum: ['pending', 'approved', 'rejected', 'all'] })
  listVerification(@Query('status') status?: string) {
    const allowed = new Set(['pending', 'approved', 'rejected', 'all']);
    const next = allowed.has(status ?? '') ? status : 'pending';
    return this.adminCompanies.listVerification(next as 'pending' | 'approved' | 'rejected' | 'all');
  }

  @Post(':id/verification')
  @ApiOperation({ summary: 'Duyệt hoặc từ chối đơn xác minh NTD' })
  reviewVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewCompanyVerificationDto,
    @CorrelationId() correlationId: string,
  ) {
    return this.adminCompanies.reviewVerification(user, id, dto, correlationId);
  }

  @Get(':id/verification/license')
  @ApiOperation({ summary: 'Xem Giấy phép ĐKKD riêng tư của doanh nghiệp (SuperAdmin)' })
  @Header('Cache-Control', 'private, no-store')
  async getVerificationLicense(@Param('id') id: string): Promise<StreamableFile> {
    const doc = await this.adminCompanies.getVerificationLicenseBuffer(id);
    if (!doc) {
      throw new NotFoundException('Doanh nghiệp chưa tải lên Giấy phép ĐKKD.');
    }
    return new StreamableFile(doc.buffer, {
      type: doc.mime,
      disposition: 'inline',
    });
  }

  @Post('bulk-action')
  @ApiOperation({ summary: 'Thao tác hàng loạt công ty: treo / kích hoạt / cấm / xoá mềm (SuperAdmin)' })
  bulkAction(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AdminBulkCompanyActionDto,
    @CorrelationId() correlationId: string,
  ) {
    return this.adminCompanies.bulkAction(user, dto.companyIds, dto.action, dto.note, correlationId);
  }

  @Post(':id/handover')
  @ApiOperation({ summary: 'Bàn giao quyền sở hữu công ty đăng hộ cho tài khoản HR/NTD (SuperAdmin)' })
  handover(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AdminHandoverCompanyDto,
    @CorrelationId() correlationId: string,
  ) {
    return this.adminCompanies.handoverToRecruiter(user, id, dto, correlationId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết công ty + thành viên + tin' })
  get(@Param('id') id: string) {
    return this.adminCompanies.get(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Treo/cấm, sửa thông tin, chỉnh trust, bật verified / trustedEmployer' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateAdminCompanyDto,
    @CorrelationId() correlationId: string,
  ) {
    return this.adminCompanies.update(user, id, dto, correlationId);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Xoá mềm công ty rác / test (SuperAdmin)' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: DeleteAdminCompanyDto | undefined,
    @CorrelationId() correlationId: string,
  ) {
    return this.adminCompanies.remove(user, id, dto?.note, correlationId);
  }
}
