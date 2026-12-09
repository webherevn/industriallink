import type { EmailMessage } from './email.types';

export function buildOtpEmail(p: {
  displayName: string;
  email: string;
  otp: string;
  purposeLabel: string;
  expiresMinutes: number;
  verifyUrl?: string;
  ctaLabel?: string;
}): EmailMessage {
  const ctaLabel = p.ctaLabel || 'Mở trang nhập mã OTP';
  const textLines = [
    `Xin chào ${p.displayName},`,
    '',
    `Mã xác thực ${p.purposeLabel} của bạn trên inLink:`,
    '',
    p.otp,
    '',
  ];
  if (p.verifyUrl) {
    textLines.push(`${ctaLabel}: ${p.verifyUrl}`, '');
  }
  textLines.push(
    `Mã có hiệu lực trong ${p.expiresMinutes} phút. Không chia sẻ mã này với người khác.`,
    '',
    'Trân trọng,',
    'inLink',
  );
  const text = textLines.join('\n');

  const ctaBlock = p.verifyUrl
    ? `
      <div style="margin:24px 0 18px;text-align:center">
        <a href="${esc(p.verifyUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#E8872A;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;padding:13px 28px;border-radius:10px">
          ${esc(ctaLabel)} &rarr;
        </a>
      </div>
      <p style="margin:0 0 16px;font-size:12px;line-height:1.6;color:#64748B;word-break:break-all">
        Nếu nút trên không hoạt động, hãy sao chép và mở đường dẫn sau trên trình duyệt:<br />
        <a href="${esc(p.verifyUrl)}" target="_blank" rel="noopener noreferrer" style="color:#0B468C;text-decoration:underline">${esc(p.verifyUrl)}</a>
      </p>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="vi"><body style="margin:0;padding:24px;background:#F8FAFC;font-family:Segoe UI,Arial,sans-serif;color:#0F172A">
  <table width="560" cellpadding="0" cellspacing="0" style="margin:0 auto;max-width:560px;width:100%;background:#ffffff;border-radius:16px;border:1px solid #E2E8F0;overflow:hidden">
    <tr><td style="background:linear-gradient(135deg,#072348,#0B468C);padding:24px 28px;color:#ffffff">
      <div style="font-size:13px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#FFD0A3">inLink</div>
      <div style="font-size:22px;font-weight:700;margin-top:6px">Mã xác thực OTP</div>
    </td></tr>
    <tr><td style="padding:28px">
      <p style="margin:0 0 12px;font-size:15px;line-height:1.6">Xin chào <strong>${esc(p.displayName)}</strong>,</p>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155">Mã xác thực <strong>${esc(p.purposeLabel)}</strong> của bạn trên hệ thống inLink là:</p>
      <div style="margin:20px 0;padding:18px 16px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;text-align:center;letter-spacing:8px;font-size:32px;font-weight:800;color:#072348;font-family:Consolas,Menlo,monospace">${esc(p.otp)}</div>
      ${ctaBlock}
      <p style="margin:16px 0 0;padding-top:16px;border-top:1px solid #F1F5F9;font-size:13px;line-height:1.6;color:#64748B">
        Mã có hiệu lực trong <strong>${p.expiresMinutes} phút</strong>. Không chia sẻ mã này với bất kỳ ai. Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email.
      </p>
    </td></tr>
  </table>
</body></html>`;

  return {
    to: p.email,
    subject: `[inLink] Mã OTP ${p.purposeLabel}`,
    text,
    html,
  };
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
