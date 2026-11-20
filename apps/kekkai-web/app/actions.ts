'use server'

/**
 * Next.js server actions — the frontend API client.
 *
 * SECURITY INVARIANT (enforced by construction):
 * This file has NO method that calls /reveal or any value-bearing endpoint.
 * The frontend API client deliberately cannot call those routes — a web session
 * token would receive 403 anyway (enforced server-side), but we also remove
 * the client-side capability entirely so there is no accidental /reveal call
 * possible from any frontend code. See 02-SECURITY-ENV-STORAGE.md §4.
 */

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

const DEFAULT_LOCAL_URL = 'http://localhost:4000';
const DEFAULT_DEPLOYED_URL = 'https://cloak-env.onrender.com';

const LOCAL_API_URL = process.env.LOCAL_API_URL || 
  (process.env.API_URL?.includes('localhost') || process.env.API_URL?.includes('127.0.0.1')
    ? process.env.API_URL
    : DEFAULT_LOCAL_URL);

const DEPLOYED_API_URL = process.env.DEPLOYED_API_URL || 
  (!process.env.API_URL?.includes('localhost') && !process.env.API_URL?.includes('127.0.0.1') && process.env.API_URL
    ? process.env.API_URL
    : DEFAULT_DEPLOYED_URL);

let activeApiUrl: string | null = null;
let lastCheckTime = 0;
const HEALTH_CACHE_TTL_MS = 10_000; // 10 seconds cache

/**
 * Dynamically resolves the API base URL:
 * If localhost (e.g. http://localhost:4000) is running and healthy, it is used.
 * Otherwise, falls back to the deployed URL (e.g. https://cloak-env.onrender.com).
 */
export async function getApiUrl(): Promise<string> {
  const now = Date.now();
  if (activeApiUrl && now - lastCheckTime < HEALTH_CACHE_TTL_MS) {
    return activeApiUrl;
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${LOCAL_API_URL}/health`, {
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      activeApiUrl = LOCAL_API_URL;
      lastCheckTime = now;
      return LOCAL_API_URL;
    }
  } catch {
    // Localhost not reachable
  }

  activeApiUrl = DEPLOYED_API_URL;
  lastCheckTime = now;
  return DEPLOYED_API_URL;
}

/**
 * Centralized fetch helper that resolves base URL dynamically,
 * with automatic fallback between local and deployed if a network error occurs.
 */
async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const baseUrl = await getApiUrl();
  const endpoint = path.startsWith('http') ? path : `${baseUrl}${path}`;

  try {
    return await fetch(endpoint, options);
  } catch (err) {
    const fallbackBase = baseUrl === LOCAL_API_URL ? DEPLOYED_API_URL : LOCAL_API_URL;
    if (fallbackBase && fallbackBase !== baseUrl && !path.startsWith('http')) {
      activeApiUrl = fallbackBase;
      lastCheckTime = Date.now();
      return await fetch(`${fallbackBase}${path}`, options);
    }
    throw err;
  }
}

async function getToken(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get('cloak-env_access_token')?.value ?? null;
}

async function apiGet(path: string) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });

  if (res.status === 401) redirect('/login');
  if (!res.ok) return null;
  return res.json();
}

// ─── Auth ──────────────────────────────────────────────────────────────────

export async function login(formData: FormData) {
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;
  const returnTo = (formData.get('returnTo') as string) || '/dashboard';

  let res: Response;
  try {
    res = await apiFetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    return { error: 'Could not connect to authentication server' };
  }

  if (!res.ok) {
    const errorData = await res.json().catch(() => null);
    return { error: errorData?.error || 'Invalid credentials' };
  }

  const data = await res.json();
  const cookieStore = await cookies();
  cookieStore.set('cloak-env_access_token', data.accessToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 15 * 60, // 15 min (matches JWT TTL)
  });

  redirect(returnTo.startsWith('/') ? returnTo : '/dashboard');
}

export async function registerUser(formData: FormData) {
  const username = (formData.get('username') as string)?.trim();
  const email = (formData.get('email') as string)?.trim();
  const password = formData.get('password') as string;
  const confirmPassword = formData.get('confirmPassword') as string;

  if (!email || !password) {
    return { error: 'Email and password are required' };
  }

  if (!username) {
    return { error: 'Username is required' };
  }

  if (password !== confirmPassword) {
    return { error: 'Passwords do not match' };
  }

  try {
    const res = await apiFetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, username, password }),
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({ error: 'Registration failed' }));
      return { error: errorData.error || 'Registration failed' };
    }
  } catch {
    return { error: 'Could not connect to authentication server' };
  }

  // Automatically log in after registration
  return login(formData);
}


export async function logout() {
  const cookieStore = await cookies();
  cookieStore.delete('cloak-env_access_token');
  redirect('/login');
}

export async function getCurrentUser() {
  return apiGet('/auth/me');
}

export async function updateProfile(username: string) {
  const token = await getToken();
  if (!token) redirect('/login');

  try {
    const res = await apiFetch('/api/auth/profile', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ username }),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { error: data?.error || 'Failed to update profile' };
    }
    return { success: true, user: data.user, message: data.message };
  } catch {
    return { error: 'Could not connect to authentication server' };
  }
}

export async function changePassword(currentPassword: string, newPassword: string) {
  const token = await getToken();
  if (!token) redirect('/login');

  try {
    const res = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ currentPassword, newPassword }),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { error: data?.error || 'Failed to change password' };
    }
    return { success: true, message: data.message || 'Password changed successfully' };
  } catch {
    return { error: 'Could not connect to authentication server' };
  }
}

// ─── Projects ──────────────────────────────────────────────────────────────

export async function getProjects() {
  const data = await apiGet('/projects');
  return data ?? [];
}

export async function getProject(projectId: string) {
  return apiGet(`/projects/${projectId}`);
}

export interface CreateProjectInput {
  name: string;
  slug?: string;
  environments?: string[];
  collaborators?: Array<{
    email: string;
    role: 'ADMIN' | 'DEVELOPER' | 'VIEWER';
  }>;
}

export async function createProject(input: string | CreateProjectInput) {
  const token = await getToken();
  if (!token) redirect('/login');

  const payload = typeof input === 'string' ? { name: input } : input;
  const { name, slug, environments, collaborators } = payload;

  const res = await apiFetch('/api/projects', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name, slug, environments }),
  });

  if (!res.ok) {
    const data = await res.json().catch(() => null);
    return { error: data?.error || 'Failed to create project' };
  }

  const project = await res.json();

  // If collaborators were provided, dispatch invites immediately
  const inviteResults: Array<{ email: string; token?: string; inviteUrl?: string; error?: string }> = [];
  if (collaborators && collaborators.length > 0 && project?.id) {
    for (const collab of collaborators) {
      if (!collab.email || !collab.email.trim()) continue;
      try {
        const inviteRes = await apiFetch(`/api/projects/${project.id}/invites`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ email: collab.email.trim(), role: collab.role }),
        });
        const inviteData = await inviteRes.json().catch(() => null);
        if (inviteRes.ok && inviteData) {
          inviteResults.push({
            email: collab.email,
            token: inviteData.token,
            inviteUrl: inviteData.inviteUrl || (inviteData.token ? `/invite/${inviteData.token}` : undefined),
          });
        } else {
          inviteResults.push({ email: collab.email, error: inviteData?.error || 'Failed to send invite' });
        }
      } catch {
        inviteResults.push({ email: collab.email, error: 'Could not connect to server' });
      }
    }
  }

  return {
    ...project,
    collaboratorInvites: inviteResults,
  };
}

export async function updateProject(projectId: string, data: { name?: string; slug?: string }) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api/projects/${projectId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    return { error: body?.error || 'Failed to update project' };
  }
  return { success: true, project: body };
}

export async function deleteProject(projectId: string) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api/projects/${projectId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    return { error: body?.error || 'Failed to delete project' };
  }
  return { success: true };
}

// ─── Environments ──────────────────────────────────────────────────────────

export async function getEnvironments(projectId: string) {
  return apiGet(`/projects/${projectId}/environments`);
}

export async function createEnvironment(projectId: string, name: string, isProtected?: boolean) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api/projects/${projectId}/environments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name, protected: isProtected }),
  });

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    return { error: body?.error || 'Failed to create environment' };
  }
  return { success: true, environment: body };
}

export async function updateEnvironment(projectId: string, envId: string, data: { name?: string; protected?: boolean }) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api/projects/${projectId}/environments/${envId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    return { error: body?.error || 'Failed to update environment' };
  }
  return { success: true, environment: body };
}

export async function deleteEnvironment(projectId: string, envId: string) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api/projects/${projectId}/environments/${envId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    return { error: body?.error || 'Failed to delete environment' };
  }
  return { success: true };
}

export async function cloneEnvironment(projectId: string, sourceEnvId: string, targetName: string) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api/projects/${projectId}/environments/${sourceEnvId}/clone`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name: targetName }),
  });

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    return { error: body?.error || 'Failed to clone environment' };
  }
  return { success: true, environment: body };
}

// ─── Secrets — METADATA ONLY ───────────────────────────────────────────────
//
// This client has NO getSecretValue(), revealSecret(), or any method that
// calls /reveal. That endpoint is CLI-only by API design AND by this client's
// intentional omission. See 02-SECURITY-ENV-STORAGE.md §4.

export async function getSecretsMetadata(projectId: string, envId: string) {
  const [project, envs, secrets] = await Promise.all([
    apiGet(`/projects/${projectId}`),
    apiGet(`/projects/${projectId}/environments`),
    apiGet(`/projects/${projectId}/environments/${envId}/secrets`),
  ]);

  const env = envs?.find((e: Record<string, unknown>) => e.id === envId);

  return {
    secrets: secrets ?? [],
    environmentName: env?.name ?? 'unknown',
    projectName: project?.name ?? 'unknown',
  };
}

export async function getSecretHistory(projectId: string, envId: string, secretId: string) {
  return apiGet(`/projects/${projectId}/environments/${envId}/secrets/${secretId}/history`);
}

// ─── Audit ─────────────────────────────────────────────────────────────────

export async function getAuditLogs(projectId?: string, page = 1, limit = 50) {
  const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (projectId) qs.set('projectId', projectId);
  return apiGet(`/audit?${qs}`);
}

export async function deleteAuditLogs(projectId?: string) {
  const token = await getToken();
  if (!token) redirect('/login');

  const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
  const res = await apiFetch(`/api/audit${qs}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });

  if (res.status === 401) redirect('/login');
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    return { error: data?.error || 'Failed to delete audit logs' };
  }
  return res.json();
}

// ─── Device code approval (web only) ──────────────────────────────────────

export async function approveDeviceCode(userCode: string, password?: string) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch('/api/auth/device/approve', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ userCode, password }),
  });

  if (!res.ok) {
    const data = await res.json().catch(() => null);
    return { error: data?.error || 'Failed to approve device code' };
  }
  return res.json();
}

// ─── Sessions & Devices ────────────────────────────────────────────────────

export async function getSessions() {
  return apiGet('/sessions');
}

export async function revokeWebSession(sessionId: string) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api/sessions/web/${sessionId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) return { error: 'Failed to revoke session' };
  return { success: true };
}

export async function revokeCliDevice(deviceId: string) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api/sessions/cli/${deviceId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) return { error: 'Failed to revoke device' };
  return { success: true };
}

// ─── Service Tokens ────────────────────────────────────────────────────────

export async function getServiceTokens(projectId: string) {
  return apiGet(`/projects/${projectId}/tokens`);
}

export async function createServiceToken(projectId: string, name: string, environmentId: string, ttlDays: number) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api/projects/${projectId}/tokens`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name, environmentId, ttlDays }),
  });

  if (!res.ok) {
    const data = await res.json().catch(() => null);
    return { error: data?.error || 'Failed to create token' };
  }
  return res.json();
}

export async function revokeServiceToken(projectId: string, tokenId: string) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api/projects/${projectId}/tokens/${tokenId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) return { error: 'Failed to revoke token' };
  return { success: true };
}

// ─── Team Invites & Members ────────────────────────────────────────────────

export async function getInvitePreview(token: string) {
  try {
    const res = await apiFetch(`/api/invites/${encodeURIComponent(token)}`, {
      cache: 'no-store',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { error: data?.error || 'Invitation not found or invalid' };
    }
    return { invite: data.invite };
  } catch {
    return { error: 'Could not connect to server' };
  }
}

export async function acceptInvite(inviteToken: string) {
  const token = await getToken();
  if (!token) return { unauthenticated: true };

  try {
    const res = await apiFetch(`/api/invites/${encodeURIComponent(inviteToken)}/accept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { 
        error: data?.error || 'Failed to accept invitation',
        status: res.status,
      };
    }
    return { success: true, project: data.project, membership: data.membership };
  } catch {
    return { error: 'Could not connect to server' };
  }
}

export async function declineInvite(inviteToken: string) {
  try {
    const res = await apiFetch(`/api/invites/${encodeURIComponent(inviteToken)}/decline`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { error: data?.error || 'Failed to decline invitation' };
    }
    return { success: true };
  } catch {
    return { error: 'Could not connect to server' };
  }
}

export async function getProjectInvites(projectId: string) {
  const data = await apiGet(`/projects/${projectId}/invites`);
  return data?.invites ?? [];
}

export async function createProjectInvite(
  projectId: string,
  email: string,
  role: string,
  environmentIds?: string[]
) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api/projects/${projectId}/invites`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ email, role, environmentIds }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    return { error: data?.error || 'Failed to create invitation' };
  }
  return {
    success: true,
    invite: data.invite,
    isResend: data.isResend,
    token: data.token,
    inviteUrl: data.inviteUrl || (data.token ? `/invite/${data.token}` : undefined),
  };
}

export async function resendProjectInvite(projectId: string, inviteId: string) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api/projects/${projectId}/invites/${inviteId}/resend`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    return { error: data?.error || 'Failed to get invitation link' };
  }
  return {
    success: true,
    invite: data.invite,
    token: data.token,
    inviteUrl: data.inviteUrl || (data.token ? `/invite/${data.token}` : undefined),
  };
}

export async function getMyPendingInvites() {
  const token = await getToken();
  if (!token) return [];
  try {
    const res = await apiFetch('/api/invites/my/pending', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const data = await res.json().catch(() => null);
    return data?.invites ?? [];
  } catch {
    return [];
  }
}

export async function acceptMyInvite(inviteId: string) {
  const token = await getToken();
  if (!token) redirect('/login');
  try {
    const res = await apiFetch(`/api/invites/my/${inviteId}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { error: data?.error || 'Failed to accept invitation' };
    return { success: true, ...data };
  } catch {
    return { error: 'Could not connect to server' };
  }
}

export async function declineMyInvite(inviteId: string) {
  const token = await getToken();
  if (!token) redirect('/login');
  try {
    const res = await apiFetch(`/api/invites/my/${inviteId}/decline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { error: data?.error || 'Failed to decline invitation' };
    return { success: true };
  } catch {
    return { error: 'Could not connect to server' };
  }
}

export async function revokeProjectInvite(projectId: string, inviteId: string) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api/projects/${projectId}/invites/${inviteId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    return { error: data?.error || 'Failed to revoke invitation' };
  }
  return { success: true };
}

export async function getProjectMembers(projectId: string) {
  const data = await apiGet(`/projects/${projectId}/members`);
  return data?.members ?? [];
}

export async function updateProjectMemberRole(projectId: string, userId: string, role: string) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api/projects/${projectId}/members/${userId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ role }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    return { error: data?.error || 'Failed to update member role' };
  }
  return { success: true, member: data.member };
}

export async function removeProjectMember(projectId: string, userId: string) {
  const token = await getToken();
  if (!token) redirect('/login');

  const res = await apiFetch(`/api/projects/${projectId}/members/${userId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    return { error: data?.error || 'Failed to remove member' };
  }
  return { success: true };
}

