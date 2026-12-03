import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { UserRole } from '@industriallink/contracts';
import { JwtAuthGuard } from '../../shared/security/jwt-auth.guard';
import { Roles } from '../../shared/security/roles.decorator';
import { RolesGuard } from '../../shared/security/roles.guard';
import { AnalyticsService } from './analytics.service';

@ApiTags('Admin Analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SuperAdmin)
@Controller('admin/analytics')
export class AnalyticsAdminController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('my-ip')
  @ApiOperation({ summary: 'Lấy IP hiện tại của SuperAdmin để loại trừ lưu lượng nội bộ' })
  myIp(@Req() req: Request) {
    return this.analytics.getClientIp(req);
  }

  @Get('overview')
  @ApiOperation({ summary: 'Tổng quan lượt truy cập' })
  overview(
    @Query('range') range?: string,
    @Query('segment') segment?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('excludeIps') excludeIps?: string,
  ) {
    return this.analytics.overview(range, segment, from, to, excludeIps);
  }

  @Get('page-detail')
  @ApiOperation({ summary: 'Phân tích chuyên sâu theo từng đường dẫn (Page Drill-down)' })
  pageDetail(
    @Query('path') path: string,
    @Query('range') range?: string,
    @Query('segment') segment?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('excludeIps') excludeIps?: string,
  ) {
    return this.analytics.pageDetail({ path, range, segment, from, to, excludeIps });
  }

  @Get('realtime')
  @ApiOperation({ summary: 'Người đang truy cập (5 phút & 30 phút)' })
  realtime() {
    return this.analytics.realtime();
  }

  @Get('sessions')
  @ApiOperation({ summary: 'Danh sách phiên (không kèm IP)' })
  sessions(
    @Query('page') page?: string,
    @Query('q') q?: string,
    @Query('segment') segment?: string,
    @Query('device') device?: string,
    @Query('engaged') engaged?: string,
    @Query('range') range?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('excludeIps') excludeIps?: string,
  ) {
    return this.analytics.sessions(
      page,
      q,
      segment,
      device,
      engaged,
      range,
      from,
      to,
      excludeIps,
    );
  }

  @Get('sessions/:sessionId')
  @ApiOperation({ summary: 'Chi tiết phiên, gồm IP' })
  session(@Param('sessionId') sessionId: string) {
    return this.analytics.sessionDetail(sessionId);
  }
}
