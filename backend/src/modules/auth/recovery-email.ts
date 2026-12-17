import { MailMessage } from './mail';
import { escapeHtml } from './verification-email';

export function passwordResetUrl(frontendUrl: string, token: string) {
  const url = new URL('/reset-password', frontendUrl);
  url.hash = new URLSearchParams({ token }).toString();
  return url.toString();
}

const footer = 'This is an automated security email from PointPal.';

export function passwordResetEmail(input: { recipient: string; ownerName: string; url: string; expiresAt: Date; jobId: string }): MailMessage {
  const { recipient, ownerName, url, expiresAt, jobId } = input;
  const expiry = expiresAt.toISOString();
  const details = `This single-use link expires 15 minutes after it was issued, at ${expiry} (UTC).`;
  const unsolicited = 'If you did not request a reset, you can ignore this email.';
  return {
    to: recipient, subject: 'Reset your PointPal password', messageId: `<password-reset-${jobId}@pointpal.invalid>`,
    text: `Hello ${ownerName},\n\nReset your PointPal password:\n${url}\n\n${details}\n${unsolicited}\n\n${footer}`,
    html: `<h1>PointPal</h1><p>Hello ${escapeHtml(ownerName)},</p><p><a href="${escapeHtml(url)}">Reset your password</a></p><p>${details}</p><p>${unsolicited}</p><p>${footer}</p>`,
  };
}

export function passwordChangedEmail(recipient: string, jobId: string): MailMessage {
  const details = 'Your PointPal password has been changed and your existing sessions have been revoked.';
  const guidance = 'Sign in using your new password. If you did not make this change, open PointPal directly and use Forgot password or contact support.';
  return {
    to: recipient, subject: 'Your PointPal password has been changed', messageId: `<password-changed-${jobId}@pointpal.invalid>`,
    text: `${details}\n\n${guidance}\n\n${footer}`,
    html: `<h1>PointPal</h1><p>${details}</p><p>${guidance}</p><p>${footer}</p>`,
  };
}
