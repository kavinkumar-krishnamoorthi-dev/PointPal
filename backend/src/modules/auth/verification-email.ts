import { MailMessage } from './mail';

export function verificationUrl(frontendUrl: string, token: string) {
  const url = new URL('/verify-email', frontendUrl);
  url.hash = new URLSearchParams({ token }).toString();
  return url.toString();
}

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] ?? character
));

export function verificationEmail(input: {
  recipient: string; ownerName: string; businessName: string; url: string; expiresAt: Date; jobId: string;
}): MailMessage {
  const { recipient, ownerName, businessName, url, expiresAt, jobId } = input;
  const expiry = expiresAt.toISOString();
  const instructions = 'If you did not register, you can ignore this email.';
  const footer = 'This is an automated email from PointPal.';
  return {
    to: recipient,
    subject: 'Verify your PointPal email address',
    messageId: `<verification-${jobId}@pointpal.invalid>`,
    text: `Hello ${ownerName},\n\nVerify the email address for ${businessName} on PointPal:\n${url}\n\nThe link expires at ${expiry} (UTC).\n${instructions}\n\n${footer}`,
    html: `<h1>PointPal</h1><p>Hello ${escapeHtml(ownerName)},</p><p>Verify the email address for ${escapeHtml(businessName)} on PointPal.</p><p><a href="${escapeHtml(url)}">Verify your email address</a></p><p>The link expires at ${expiry} (UTC).</p><p>${instructions}</p><p>${footer}</p>`,
  };
}
