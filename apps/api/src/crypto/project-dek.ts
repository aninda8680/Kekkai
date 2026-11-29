import prisma from '../db/prisma';
import { generateDek } from './envelope';
import { getActiveKekVersion, unwrapDek, wrapDek } from './kek';

/** Install a project's DEK once; concurrent first writers use the winning DEK. */
export async function getOrCreateProjectDek(projectId: string): Promise<Buffer> {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new Error('Project not found');
  if (project.wrappedDek) return unwrapDek(project.wrappedDek, projectId, project.kekVersion);

  const candidate = generateDek();
  try {
    const version = getActiveKekVersion();
    const wrapped = wrapDek(candidate, projectId, version);
    const result = await prisma.project.updateMany({
      where: { id: projectId, wrappedDek: null },
      data: { wrappedDek: wrapped, kekVersion: version },
    });
    if (result.count === 1) return Buffer.from(candidate);

    const winner = await prisma.project.findUnique({ where: { id: projectId } });
    if (!winner?.wrappedDek) throw new Error('Project DEK initialization failed');
    return unwrapDek(winner.wrappedDek, projectId, winner.kekVersion);
  } finally {
    candidate.fill(0);
  }
}
