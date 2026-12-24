import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { generateAccessToken, generateFamilyId, hashToken, type TokenType } from '../auth/tokens';

export async function issueTestAccessToken(prisma: PrismaClient, userId: string, type: TokenType) {
  if (type === 'web') {
    const session = await prisma.webSession.create({
      data: { userId, sessionToken: hashToken(randomUUID()), expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
    });
    return generateAccessToken(userId, type, { sessionId: session.id });
  }

  const deviceId = randomUUID();
  const token = generateAccessToken(userId, type, { deviceId });
  await prisma.cliDevice.create({
    data: { id: deviceId, userId, name: 'Test device', tokenHash: hashToken(token), familyId: generateFamilyId() },
  });
  return token;
}
