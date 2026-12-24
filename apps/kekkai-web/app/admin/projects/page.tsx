import { getAdminProjects } from '../../actions';
import { FolderGit2, ShieldCheck } from 'lucide-react';

interface AdminProject {
  id: string;
  name: string;
  slug: string;
  owner: { username: string | null; email: string };
  environmentsCount: number;
  membersCount: number;
  serviceTokensCount: number;
  kekVersion: string;
  createdAt: string;
}

export default async function AdminProjectsPage() {
  const data = await getAdminProjects(1, 50).catch(() => null);
  const projects: AdminProject[] = data?.projects || [];

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 font-mono text-xs text-violet-400 font-semibold uppercase tracking-wider mb-2">
          <FolderGit2 className="w-4 h-4" />
          <span>Global Projects</span>
        </div>
        <h1 className="text-2xl font-medium tracking-tight text-[#EDEDED]">
          All Project Vaults
        </h1>
        <p className="mt-1 text-sm text-[#8A8A8F]">
          Platform-wide inventory of all encrypted vaults, their owners, and cryptographic KEK bindings.
        </p>
      </div>

      <div className="border border-white/[.08] rounded overflow-hidden bg-[#0d0d0e]">
        <table className="w-full text-left font-mono text-xs">
          <thead className="bg-white/[.03] text-[#8A8A8F] border-b border-white/[.08]">
            <tr>
              <th className="py-3 px-4">Vault Name / Slug</th>
              <th className="py-3 px-4">Owner</th>
              <th className="py-3 px-4">Environments</th>
              <th className="py-3 px-4">Members</th>
              <th className="py-3 px-4">CI Tokens</th>
              <th className="py-3 px-4">KEK Version</th>
              <th className="py-3 px-4">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[.06]">
            {projects.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-[#8A8A8F]">
                  No projects created yet.
                </td>
              </tr>
            ) : (
              projects.map((p) => (
                <tr key={p.id} className="hover:bg-white/[.02]">
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-[#EDEDED]">{p.name}</div>
                    <div className="text-[11px] text-[#8A8A8F]">{p.slug}</div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="text-[#EDEDED]">@{p.owner?.username || 'unknown'}</div>
                    <div className="text-[11px] text-[#8A8A8F]">{p.owner?.email}</div>
                  </td>
                  <td className="py-3.5 px-4 text-[#EDEDED]">
                    {p.environmentsCount} tier{p.environmentsCount === 1 ? '' : 's'}
                  </td>
                  <td className="py-3.5 px-4 text-[#EDEDED]">
                    {p.membersCount} member{p.membersCount === 1 ? '' : 's'}
                  </td>
                  <td className="py-3.5 px-4 text-[#8A8A8F]">
                    {p.serviceTokensCount} active
                  </td>
                  <td className="py-3.5 px-4">
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#7CFFB2]">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{p.kekVersion}</span>
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-[#8A8A8F] text-[11px]">
                    {new Date(p.createdAt).toLocaleDateString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
