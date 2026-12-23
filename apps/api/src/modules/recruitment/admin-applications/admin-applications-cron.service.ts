import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { VN_TIME_ZONE } from '../../../shared/domain/vn-date.util';
import { AdminApplicationsService } from './admin-applications.service';

/**
 * Cron tự động nhắc NTD đầu ngày làm việc (09:30 giờ VN) nếu có hồ sơ ứng viên
 * quá 24 giờ chưa xử lý. Chống spam: bỏ qua công ty đã được nhắc trong 24h gần nhất.
 */
@Injectable()
export class AdminApplicationsCronService {
  private readonly logger = new Logger(AdminApplicationsCronService.name);

  constructor(private readonly adminApps: AdminApplicationsService) {}

  @Cron('0 30 9 * * *', { timeZone: VN_TIME_ZONE })
  async runDailySlaReminder(): Promise<void> {
    try {
      const res = await this.adminApps.runAutoSlaReminders(null, 'auto-sla-daily-cron');
      if (res.remindedCompanies > 0) {
        this.logger.log(
          `Auto-SLA 09:30: đã nhắc ${res.remindedCompanies}/${res.scannedCompanies} công ty (${res.emailsSent} email).`,
        );
      }
    } catch (err) {
      this.logger.error(
        `Auto-SLA cron thất bại: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
