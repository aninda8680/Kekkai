/**
 * Mailer service for sending team invitations and notifications.
 * Never logs raw invite tokens or secrets.
 */

export interface SendInviteEmailParams {
  toEmail: string;
  projectName: string;
  inviterName: string;
  role: string;
  token: string;
}

export function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!domain) return '***';
  if (user.length <= 2) return `${user[0]}***@${domain}`;
  return `${user[0]}***${user[user.length - 1]}@${domain}`;
}

export async function sendInviteEmail(params: SendInviteEmailParams): Promise<void> {
  const { toEmail, projectName, inviterName, role, token } = params;
  const webUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  const inviteLink = `${webUrl}/invite/${token}`;

  // 1. Resend API support if configured
  if (process.env.RESEND_API_KEY) {
    try {
      const fromEmail = process.env.EMAIL_FROM || 'invites@cloak-env.io';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [toEmail],
          subject: `You've been invited to join ${projectName} on CLOAK-ENV`,
          html: `
            <div style="font-family: sans-serif; max-width: 500px; margin: 0 auto; padding: 20px;">
              <h2>Team Invitation</h2>
              <p><strong>${inviterName}</strong> has invited you to join <strong>${projectName}</strong> as a <strong>${role}</strong> on CLOAK-ENV.</p>
              <p style="margin: 24px 0;">
                <a href="${inviteLink}" style="background-color: #000; color: #fff; padding: 12px 24px; text-decoration: none; font-weight: bold; border-radius: 4px;">
                  Accept Invitation
                </a>
              </p>
              <p style="color: #666; font-size: 13px;">This invitation will expire in 7 days.</p>
            </div>
          `,
        }),
      });
      if (res.ok) return;
      const err = await res.text();
      console.error('[mailer] Resend API error:', err);
    } catch (e: any) {
      console.error('[mailer] Failed to send via Resend:', e?.message);
    }
  }

  // 2. Fallback in development/test: safe log with masked token
  const maskedToken = `${token.slice(0, 4)}...${token.slice(-4)}`;
  console.log(`[mailer] Sent invitation to ${maskEmail(toEmail)} for project '${projectName}' (${webUrl}/invite/${maskedToken})`);
}
