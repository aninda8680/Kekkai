-- CreateEnum
CREATE TYPE "IntegrationProvider" AS ENUM ('vercel', 'render');

-- CreateEnum
CREATE TYPE "IntegrationSyncStatus" AS ENUM ('IDLE', 'SYNCED', 'ERROR');

-- CreateTable
CREATE TABLE "PlatformIntegration" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "environmentId" TEXT NOT NULL,
    "provider" "IntegrationProvider" NOT NULL,
    "name" TEXT NOT NULL,
    "externalProjectId" TEXT NOT NULL,
    "externalTeamId" TEXT,
    "externalTargets" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "encryptedToken" TEXT NOT NULL,
    "tokenNonce" TEXT NOT NULL,
    "tokenAuthTag" TEXT NOT NULL,
    "tokenAad" TEXT NOT NULL,
    "kekVersion" TEXT NOT NULL,
    "autoSync" BOOLEAN NOT NULL DEFAULT true,
    "pruneMissing" BOOLEAN NOT NULL DEFAULT false,
    "managedKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "syncLeaseId" TEXT,
    "syncLeaseUntil" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3),
    "lastSyncStatus" "IntegrationSyncStatus" NOT NULL DEFAULT 'IDLE',
    "lastSyncError" VARCHAR(160),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformIntegration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlatformIntegration_projectId_environmentId_autoSync_idx" ON "PlatformIntegration"("projectId", "environmentId", "autoSync");

-- CreateIndex
CREATE UNIQUE INDEX "Environment_id_projectId_key" ON "Environment"("id", "projectId");

-- AddForeignKey
ALTER TABLE "PlatformIntegration" ADD CONSTRAINT "PlatformIntegration_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformIntegration" ADD CONSTRAINT "PlatformIntegration_environmentId_projectId_fkey" FOREIGN KEY ("environmentId", "projectId") REFERENCES "Environment"("id", "projectId") ON DELETE CASCADE ON UPDATE CASCADE;
