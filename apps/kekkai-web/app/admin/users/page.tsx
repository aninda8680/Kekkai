import { getAdminUsers, getCurrentUser } from '../../actions';
import { UsersClient } from './UsersClient';
import { Users } from 'lucide-react';

export default async function AdminUsersPage() {
  const [usersData, currentUser] = await Promise.all([
    getAdminUsers('', 1, 50).catch(() => null),
    getCurrentUser().catch(() => null),
  ]);

  const users = usersData?.users || [];
  const pagination = usersData?.pagination || { page: 1, limit: 50, totalCount: 0, totalPages: 1 };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 font-mono text-xs text-violet-400 font-semibold uppercase tracking-wider mb-2">
          <Users className="w-4 h-4" />
          <span>Access & Permissions</span>
        </div>
        <h1 className="text-2xl font-medium tracking-tight text-[#EDEDED]">
          Platform User Directory
        </h1>
        <p className="mt-1 text-sm text-[#8A8A8F]">
          Manage registered users, grant or revoke superadmin authority, and lock compromised accounts.
        </p>
      </div>

      <UsersClient
        initialUsers={users}
        initialPagination={pagination}
        currentUserId={currentUser?.id || ''}
      />
    </div>
  );
}
