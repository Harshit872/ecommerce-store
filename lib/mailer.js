import nodemailer from 'nodemailer';

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Create a short-lived Nodemailer transport for Gmail SMTP (port 465 SSL).
 * Avoids persistent pooling for serverless environments.
 */
function createGmailTransport(createTransportFn = nodemailer.createTransport) {
  const user = process.env.GMAIL_SMTP_USER?.trim();
  const pass = (process.env.GMAIL_SMTP_APP_PASSWORD || '').replace(/\s+/g, '');

  if (!user || !pass) {
    throw new Error('Gmail SMTP credentials are not configured.');
  }

  return createTransportFn({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    pool: false,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
    auth: {
      user,
      pass,
    },
  });
}

/**
 * Send a 6-digit ATELIER signup verification email via Gmail SMTP.
 */
export async function sendOtpEmail({ to, name, otp }, deps = {}) {
  const createTransportFn = deps.createTransport || nodemailer.createTransport;
  const fromAddress =
    process.env.GMAIL_SMTP_USER?.trim() || 'no-reply@atelierstore.in';
  const safeName = (name || 'there').trim();
  const escapedName = escapeHtml(safeName);
  const escapedOtp = escapeHtml(otp);

  const transporter = createGmailTransport(createTransportFn);

  const subject = 'Your ATELIER verification code';
  const text = [
    `Hi ${safeName},`,
    '',
    `Your ATELIER account verification code is: ${otp}`,
    '',
    'This code expires in 10 minutes. If you did not request this signup, you can safely ignore this email.',
    '',
    '— ATELIER',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px; color: #0f172a; background-color: #ffffff;">
      <p style="font-size: 12px; font-weight: 600; letter-spacing: 0.16em; text-transform: uppercase; color: #64748b; margin: 0 0 16px;">ATELIER</p>
      <h1 style="font-size: 20px; font-weight: 600; margin: 0 0 12px; color: #0f172a;">Verify your email address</h1>
      <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 24px;">
        Hi ${escapedName}, enter the verification code below to finish creating your ATELIER account.
      </p>
      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; text-align: center; margin: 0 0 24px;">
        <span style="font-size: 32px; font-weight: 700; letter-spacing: 0.25em; color: #0f172a;">${escapedOtp}</span>
      </div>
      <p style="font-size: 13px; line-height: 1.5; color: #64748b; margin: 0;">
        This code expires in 10 minutes. If you did not request this, you can safely ignore this email.
      </p>
    </div>
  `.trim();

  await transporter.sendMail({
    from: `ATELIER <${fromAddress}>`,
    to,
    subject,
    text,
    html,
  });
}
