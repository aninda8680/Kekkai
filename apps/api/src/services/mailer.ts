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
  const { toEmail, projectName, token } = params;
  const webUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  const maskedToken = `${token.slice(0, 4)}...${token.slice(-4)}`;

  // Outgoing mail dispatch disabled — invitations are created and accepted only on the website.
  console.log(`[invites] Invitation created for ${maskEmail(toEmail)} in '${projectName}' (${webUrl}/invite/${maskedToken})`);
}
