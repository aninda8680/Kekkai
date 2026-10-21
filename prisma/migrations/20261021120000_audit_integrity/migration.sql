-- AlterTable: User (Add pseudonymous actorRef)
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "actorRef" TEXT;
UPDATE "User" SET "actorRef" = gen_random_uuid()::text WHERE "actorRef" IS NULL;
ALTER TABLE "User" ALTER COLUMN "actorRef" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "User_actorRef_key" ON "User"("actorRef");

-- DropForeignKey from AuditLog to User (Eliminates cascade deletion of audit trail)
ALTER TABLE "AuditLog" DROP CONSTRAINT IF EXISTS "AuditLog_userId_fkey";

-- AlterTable: AuditLog (Expand-only additions)
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "actorRef" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "chainScope" TEXT NOT NULL DEFAULT 'global';
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "hashVersion" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "keyVersion" TEXT NOT NULL DEFAULT 'v1';
ALTER TABLE "AuditLog" ALTER COLUMN "userId" DROP NOT NULL;

-- Backfill legacy rows with unique legacy chainScopes to prevent unique constraint collisions
UPDATE "AuditLog" SET "chainScope" = CONCAT('legacy:', "id") WHERE "chainScope" = 'global';

-- CreateIndex: Unique index to enforce single linear chain per chainScope and eliminate chain forks
CREATE UNIQUE INDEX IF NOT EXISTS "AuditLog_chainScope_prevHash_key" ON "AuditLog"("chainScope", "prevHash");

-- CreateIndex: Composite index on (projectId, createdAt DESC)
CREATE INDEX IF NOT EXISTS "AuditLog_projectId_createdAt_idx" ON "AuditLog"("projectId", "createdAt" DESC);

-- CreateIndex: Index on (chainScope, createdAt DESC)
CREATE INDEX IF NOT EXISTS "AuditLog_chainScope_createdAt_idx" ON "AuditLog"("chainScope", "createdAt" DESC);

-- CreateIndex: Index on actorRef
CREATE INDEX IF NOT EXISTS "AuditLog_actorRef_idx" ON "AuditLog"("actorRef");

-- DB Role Hardening: Revoke UPDATE, DELETE, TRUNCATE on AuditLog from runtime app role if configured
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "AuditLog" FROM app_user;
  END IF;
END $$;
