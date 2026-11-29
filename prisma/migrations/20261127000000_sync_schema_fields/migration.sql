-- Non-destructive additive migration to sync Prisma schema fields with existing migrations.
-- Ensures fresh deployments via `prisma migrate deploy` include User.role, User.usernameChangedAt,
-- Secret.deletedAt, and the Secret(environmentId, deletedAt) composite index.

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "role" TEXT NOT NULL DEFAULT 'USER';
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "usernameChangedAt" TIMESTAMP(3);

ALTER TABLE "Secret" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "Secret_environmentId_deletedAt_idx" ON "Secret"("environmentId", "deletedAt");
