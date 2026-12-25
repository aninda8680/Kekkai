'use client';

import React, { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  createIntegration,
  deleteIntegration,
  syncIntegration,
  updateIntegration,
  type IntegrationMetadata,
  type IntegrationTarget,
} from '@/app/actions';
import { ProviderMark } from '@/components/ProviderMark';
import { TypedConfirmationModal } from '@/components/TypedConfirmationModal';

export interface BridgeEnvironment {
  id: string;
  name: string;
  protected?: boolean;
  secretCount?: number;
}

const TARGET_OPTIONS: ReadonlyArray<{ value: IntegrationTarget; label: string; hint: string }> = [
  { value: 'production', label: 'Production', hint: 'Live prod builds' },
  { value: 'preview', label: 'Preview', hint: 'PR & branch previews' },
  { value: 'development', label: 'Development', hint: 'vercel env pull' },
];

const PROVIDER_META = {
  vercel: {
    label: 'Vercel',
    tagline: 'Encrypted Project Env Sync',
    detail: 'v10 batch upsert with deployment target scoping',
    idLabel: 'Vercel Project ID or Name',
    idPlaceholder: 'prj_xxxxxxxxx or my-web-app',
    tokenLabel: 'Vercel API Token',
    tokenPlaceholder: '••••••••••••••••••••••••',
  },
  render: {
    label: 'Render',
    tagline: 'Service Env Var Relay',
    detail: 'Batched service env updates with managed-key tracking',
    idLabel: 'Render Service ID',
    idPlaceholder: 'srv-xxxxxxxxxxxxxxxxxxxx',
    tokenLabel: 'Render API Key',
    tokenPlaceholder: 'rnd_••••••••••••••••••••',
  },
} as const;

function formatUtc(iso: string): string {
  return `${iso.slice(0, 16).replace('T', ' ')} UTC`;
}

function formatRelativeTime(iso: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  if (diffSec < 45) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function ToggleRow({
  name,
  checked,
  onChange,
  title,
  description,
  caution,
}: {
  name: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  title: string;
  description: string;
  caution?: boolean;
}) {
  return (
    <label className="flex items-start justify-between gap-3 rounded-md border border-[var(--d-border)] bg-[var(--d-bg)] p-3 cursor-pointer hover:border-[var(--d-border-strong)] transition-colors">
      <div className="space-y-0.5 min-w-0">
        <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--d-text)]">
          <span>{title}</span>
          {caution && (
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/25 text-amber-400">
              destructive
            </span>
          )}
        </div>
        <p className="text-[11px] text-[var(--d-muted)] leading-relaxed">{description}</p>
      </div>
      <span className="relative inline-flex shrink-0 items-center pt-0.5">
        <input
          type="checkbox"
          name={name}
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={`w-9 h-5 rounded-full border transition-colors flex items-center px-0.5 ${
            checked
              ? 'bg-[var(--d-accent)] border-[var(--d-accent)] justify-end'
              : 'bg-[var(--d-elevated)] border-[var(--d-border-strong)] justify-start'
          }`}
        >
          <span
            className={`w-3.5 h-3.5 rounded-full transition-transform ${
              checked ? 'bg-[var(--d-accent-fg)]' : 'bg-[var(--d-muted)]'
            }`}
          />
        </span>
      </span>
    </label>
  );
}

function TargetSelector({
  selected,
  onToggle,
}: {
  selected: IntegrationTarget[];
  onToggle: (target: IntegrationTarget) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <div className="flex items-center justify-between">
        <legend className="text-xs font-medium text-[var(--d-text)]">
          Vercel Deployment Targets
        </legend>
        <span className="font-mono text-[10px] text-[var(--d-muted)]">
          Select at least one
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {TARGET_OPTIONS.map((option) => {
          const active = selected.includes(option.value);
          return (
            <label
              key={option.value}
              className={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 cursor-pointer transition-all ${
                active
                  ? 'border-[var(--d-accent-border)] bg-[var(--d-accent-soft)] text-[var(--d-text)]'
                  : 'border-[var(--d-border)] bg-[var(--d-bg)] text-[var(--d-muted)] hover:border-[var(--d-border-strong)] hover:text-[var(--d-text)]'
              }`}
            >
              <input
                type="checkbox"
                name="externalTargets"
                value={option.value}
                checked={active}
                onChange={() => onToggle(option.value)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`mt-0.5 w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                  active
                    ? 'border-[var(--d-accent)] bg-[var(--d-accent)] text-[var(--d-accent-fg)]'
                    : 'border-[var(--d-border-strong)] bg-transparent'
                }`}
              >
                {active && (
                  <svg viewBox="0 0 12 12" className="w-2.5 h-2.5" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M2.5 6.2 5 8.7 9.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-medium leading-tight">{option.label}</span>
                <span className="block text-[10px] font-mono text-[var(--d-muted)] mt-0.5">{option.hint}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function ConduitRail({
  status,
  autoSync,
  isSyncing,
  reducedMotion,
}: {
  status: 'IDLE' | 'SYNCED' | 'ERROR';
  autoSync: boolean;
  isSyncing: boolean;
  reducedMotion: boolean;
}) {
  const isError = status === 'ERROR' && !isSyncing;
  const isActive = isSyncing || (status === 'SYNCED' && autoSync);

  return (
    <div className="flex flex-col items-center justify-center gap-1.5 py-1 px-2 min-w-[120px]">
      <div className="relative w-full h-5 flex items-center">
        {/* Base line */}
        <div
          className={`w-full h-px ${
            isSyncing
              ? 'bg-[var(--d-accent)]'
              : isError
              ? 'bg-red-500/50 border-t border-dashed border-red-400/60'
              : isActive
              ? 'bg-[var(--d-accent-border)]'
              : 'border-t border-dashed border-[var(--d-border-strong)]'
          }`}
        />

        {/* Animated encrypted packet */}
        {isActive && !reducedMotion && (
          <motion.span
            aria-hidden="true"
            className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[var(--d-accent)] shadow-[0_0_10px_rgba(124,255,178,0.65)]"
            animate={{ left: ['4%', '88%'], opacity: [0, 1, 1, 0] }}
            transition={{
              repeat: Infinity,
              duration: isSyncing ? 0.95 : 2.6,
              ease: 'easeInOut',
            }}
          />
        )}

        {/* Center badge */}
        <span
          className={`relative z-10 mx-auto inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider ${
            isSyncing
              ? 'border-[var(--d-accent)] bg-[var(--d-surface)] text-[var(--d-accent)]'
              : isError
              ? 'border-red-500/40 bg-[var(--d-surface)] text-red-400'
              : isActive
              ? 'border-[var(--d-accent-border)] bg-[var(--d-surface)] text-[var(--d-accent)]'
              : 'border-[var(--d-border)] bg-[var(--d-surface)] text-[var(--d-muted)]'
          }`}
        >
          {isSyncing ? (
            <>
              <RefreshCw className="w-2.5 h-2.5 animate-spin" aria-hidden="true" />
              Relaying
            </>
          ) : isError ? (
            <>
              <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" />
              Halted
            </>
          ) : autoSync ? (
            <>
              <Zap className="w-2.5 h-2.5" aria-hidden="true" />
              Auto-Sync
            </>
          ) : (
            <>Manual</>
          )}
        </span>

        <ArrowRight
          className={`w-3.5 h-3.5 shrink-0 ml-1 ${
            isError
              ? 'text-red-400'
              : isActive
              ? 'text-[var(--d-accent)]'
              : 'text-[var(--d-muted)]'
          }`}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}

function StatusBadge({
  status,
  isSyncing,
}: {
  status: 'IDLE' | 'SYNCED' | 'ERROR';
  isSyncing: boolean;
}) {
  if (isSyncing) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--d-accent-border)] bg-[var(--d-accent-soft)] px-2 py-0.5 font-mono text-[10px] text-[var(--d-accent)]">
        <RefreshCw className="w-2.5 h-2.5 animate-spin" aria-hidden="true" />
        Syncing
      </span>
    );
  }
  if (status === 'SYNCED') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--d-accent-border)] bg-[var(--d-accent-soft)] px-2 py-0.5 font-mono text-[10px] text-[var(--d-accent)]">
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--d-accent)]" />
        Synced
      </span>
    );
  }
  if (status === 'ERROR') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 font-mono text-[10px] text-red-400">
        <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
        Sync Error
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--d-border)] bg-[var(--d-elevated)] px-2 py-0.5 font-mono text-[10px] text-[var(--d-muted)]">
      <span className="w-1.5 h-1.5 rounded-full bg-[var(--d-muted)]" />
      Standby
    </span>
  );
}

export function IntegrationsClient({
  projectId,
  integrations,
  environments,
}: {
  projectId: string;
  integrations: IntegrationMetadata[];
  environments: BridgeEnvironment[];
}) {
  const router = useRouter();
  const reducedMotion = Boolean(useReducedMotion());

  const [localAdded, setLocalAdded] = useState<IntegrationMetadata[]>([]);
  const [localPatched, setLocalPatched] = useState<
    Record<string, { data: IntegrationMetadata; baseUpdatedAt: string; baseLastSyncedAt: string | null }>
  >({});
  const [localDeletedIds, setLocalDeletedIds] = useState<string[]>([]);
  const [nowMs, setNowMs] = useState(0);

  // Builder state (token itself is NEVER stored in React state)
  const [connecting, setConnecting] = useState(false);
  const [provider, setProvider] = useState<'vercel' | 'render'>('vercel');
  const [previewName, setPreviewName] = useState('');
  const [selectedEnvId, setSelectedEnvId] = useState(environments[0]?.id ?? '');
  const [previewExternalId, setPreviewExternalId] = useState('');
  const [builderTargets, setBuilderTargets] = useState<IntegrationTarget[]>(['production']);
  const [builderAutoSync, setBuilderAutoSync] = useState(true);
  const [builderPrune, setBuilderPrune] = useState(false);

  // Filter & drawer state
  const [filterProvider, setFilterProvider] = useState<'all' | 'vercel' | 'render' | 'error'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTargets, setEditTargets] = useState<IntegrationTarget[]>(['production']);
  const [editAutoSync, setEditAutoSync] = useState(true);
  const [editPrune, setEditPrune] = useState(false);

  // Action feedback state
  const [isConnectingSubmit, setIsConnectingSubmit] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState<IntegrationMetadata | null>(null);
  const [syncFlash, setSyncFlash] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const immediate = setTimeout(() => setNowMs(Date.now()), 0);
    const interval = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      clearTimeout(immediate);
      clearInterval(interval);
    };
  }, []);

  const items = useMemo(() => {
    const serverIds = new Set(integrations.map((row) => row.id));
    const deletedSet = new Set(localDeletedIds);
    const combined = [
      ...localAdded.filter((row) => !serverIds.has(row.id)),
      ...integrations,
    ].filter((row) => !deletedSet.has(row.id));

    return combined.map((row) => {
      const override = localPatched[row.id];
      if (
        override &&
        override.baseUpdatedAt === row.updatedAt &&
        override.baseLastSyncedAt === row.lastSyncedAt
      ) {
        return override.data;
      }
      return row;
    });
  }, [integrations, localAdded, localPatched, localDeletedIds]);

  const effectiveEnvId = environments.some((env) => env.id === selectedEnvId)
    ? selectedEnvId
    : (environments[0]?.id ?? '');

  const envMap = useMemo(
    () => new Map(environments.map((env) => [env.id, env])),
    [environments],
  );

  const stats = useMemo(() => {
    const vercelCount = items.filter((item) => item.provider === 'vercel').length;
    const renderCount = items.filter((item) => item.provider === 'render').length;
    const autoCount = items.filter((item) => item.autoSync).length;
    const errorCount = items.filter((item) => item.lastSyncStatus === 'ERROR').length;
    const syncedCount = items.filter((item) => item.lastSyncStatus === 'SYNCED').length;
    return { vercelCount, renderCount, autoCount, errorCount, syncedCount };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filterProvider === 'vercel' && item.provider !== 'vercel') return false;
      if (filterProvider === 'render' && item.provider !== 'render') return false;
      if (filterProvider === 'error' && item.lastSyncStatus !== 'ERROR') return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.externalProjectId.toLowerCase().includes(q) ||
        item.environment.name.toLowerCase().includes(q)
      );
    });
  }, [items, filterProvider, searchQuery]);

  const anyBusy = Boolean(isConnectingSubmit || syncingId || savingId || deletingId);

  function openBuilder(presetProvider: 'vercel' | 'render' = 'vercel') {
    setProvider(presetProvider);
    setPreviewName('');
    setPreviewExternalId('');
    setBuilderTargets(['production']);
    setBuilderAutoSync(true);
    setBuilderPrune(false);
    setError('');
    setMessage('');
    setConnecting(true);
  }

  function toggleTarget(
    list: IntegrationTarget[],
    setter: (next: IntegrationTarget[]) => void,
    value: IntegrationTarget,
  ) {
    if (list.includes(value)) {
      setter(list.filter((item) => item !== value));
    } else {
      setter([...list, value]);
    }
  }

  function openEditDrawer(integration: IntegrationMetadata) {
    if (editingId === integration.id) {
      setEditingId(null);
      return;
    }
    setEditingId(integration.id);
    setEditTargets(
      integration.externalTargets.length > 0 ? integration.externalTargets : ['production'],
    );
    setEditAutoSync(integration.autoSync);
    setEditPrune(integration.pruneMissing);
    setError('');
  }

  async function handleConnect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (anyBusy) return;
    if (provider === 'vercel' && builderTargets.length === 0) {
      setError('Select at least one Vercel deployment target (Production, Preview, or Development).');
      return;
    }

    const form = event.currentTarget;
    const data = new FormData(form);
    const credential = form.elements.namedItem('token');
    if (credential instanceof HTMLInputElement) credential.value = '';

    setIsConnectingSubmit(true);
    setError('');
    setMessage('');
    try {
      const result = await createIntegration(projectId, data);
      if (result.error) {
        setError(result.error);
        return;
      }
      if (result.integration) {
        setLocalAdded((prev) => [result.integration!, ...prev]);
      }
      setConnecting(false);
      setMessage('Bridge verified and sealed with your project key. Run Sync Now to push existing secrets.');
      router.refresh();
    } catch {
      setError('The integration request failed.');
    } finally {
      setIsConnectingSubmit(false);
    }
  }

  async function handleUpdate(event: FormEvent<HTMLFormElement>, integration: IntegrationMetadata) {
    event.preventDefault();
    if (anyBusy) return;
    if (integration.provider === 'vercel' && editTargets.length === 0) {
      setError('Select at least one Vercel deployment target before saving.');
      return;
    }

    setSavingId(integration.id);
    setError('');
    setMessage('');
    try {
      const result = await updateIntegration(projectId, integration.id, {
        autoSync: editAutoSync,
        pruneMissing: editPrune,
        ...(integration.provider === 'vercel' ? { externalTargets: editTargets } : {}),
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      if (result.integration) {
        setLocalPatched((prev) => ({
          ...prev,
          [integration.id]: {
            data: result.integration!,
            baseUpdatedAt: integration.updatedAt,
            baseLastSyncedAt: integration.lastSyncedAt,
          },
        }));
      }
      setEditingId(null);
      setMessage(`Saved bridge policy for "${integration.name}".`);
      router.refresh();
    } catch {
      setError('Could not save integration settings.');
    } finally {
      setSavingId(null);
    }
  }

  async function handleSync(integration: IntegrationMetadata) {
    if (anyBusy) return;
    setSyncingId(integration.id);
    setError('');
    setMessage('');
    try {
      const result = await syncIntegration(projectId, integration.id);
      if (result.error) {
        setError(result.error);
        return;
      }
      if (result.status === 'ERROR') {
        setError(`Sync failed for "${integration.name}". Review the bridge error below.`);
      } else {
        setSyncFlash((prev) => ({
          ...prev,
          [integration.id]: `Pushed ${result.syncedCount} ${result.syncedCount === 1 ? 'key' : 'keys'}`,
        }));
        setLocalPatched((prev) => ({
          ...prev,
          [integration.id]: {
            data: {
              ...integration,
              lastSyncStatus: 'SYNCED',
              lastSyncedAt: result.lastSyncedAt ?? new Date().toISOString(),
              lastSyncError: null,
            },
            baseUpdatedAt: integration.updatedAt,
            baseLastSyncedAt: integration.lastSyncedAt,
          },
        }));
        setMessage(
          `Synced ${result.syncedCount} encrypted ${result.syncedCount === 1 ? 'variable' : 'variables'} to ${integration.name}.`,
        );
      }
      router.refresh();
    } catch {
      setError('Sync failed unexpectedly.');
    } finally {
      setSyncingId(null);
    }
  }

  async function handleDisconnect() {
    if (!disconnecting || anyBusy) return;
    const target = disconnecting;
    setDisconnecting(null);
    setDeletingId(target.id);
    setError('');
    setMessage('');
    try {
      const result = await deleteIntegration(projectId, target.id);
      if (result.error) {
        setError(result.error);
        return;
      }
      setLocalDeletedIds((prev) => [...prev, target.id]);
      if (editingId === target.id) setEditingId(null);
      setMessage(`Disconnected "${target.name}" and erased its stored provider credential.`);
      router.refresh();
    } catch {
      setError('Could not disconnect integration.');
    } finally {
      setDeletingId(null);
    }
  }

  const builderEnv = envMap.get(effectiveEnvId) ?? environments[0];

  return (
    <div className="space-y-5">
      <TypedConfirmationModal
        isOpen={!!disconnecting}
        title="Disconnect Secret Bridge"
        description={`Disconnect "${disconnecting?.name ?? ''}" and stop syncing secrets from ${disconnecting?.environment.name ?? 'this environment'}.`}
        warning="This permanently deletes the encrypted provider credential from CLOAK-ENV. Existing variables already on the provider remain untouched."
        confirmText={`disconnect ${disconnecting?.name ?? ''}`}
        actionLabel="Disconnect Bridge"
        onConfirm={handleDisconnect}
        onCancel={() => setDisconnecting(null)}
      />

      {/* ── Bridge Control Deck Telemetry Strip ───────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px rounded-lg border border-[var(--d-border)] bg-[var(--d-border)] overflow-hidden">
        <div className="bg-[var(--d-surface)] p-3.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--d-muted)]">
            <span>Active Bridges</span>
            <Activity className="w-3.5 h-3.5 text-[var(--d-accent)]" aria-hidden="true" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-lg font-semibold font-mono tabular-nums text-[var(--d-text)]">
              {items.length}
            </span>
            <div className="flex items-center gap-1.5 font-mono text-[10px] text-[var(--d-muted)]">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--d-elevated)] border border-[var(--d-border)]">
                <ProviderMark provider="vercel" className="w-2.5 h-2.5" />
                {stats.vercelCount}
              </span>
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--d-elevated)] border border-[var(--d-border)]">
                <ProviderMark provider="render" className="w-2.5 h-2.5" />
                {stats.renderCount}
              </span>
            </div>
          </div>
        </div>

        <div className="bg-[var(--d-surface)] p-3.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--d-muted)]">
            <span>Auto-Relay Armed</span>
            <Zap className="w-3.5 h-3.5 text-[var(--d-accent)]" aria-hidden="true" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-lg font-semibold font-mono tabular-nums text-[var(--d-text)]">
              {stats.autoCount}
              <span className="text-xs text-[var(--d-muted)] font-normal"> / {items.length}</span>
            </span>
            <span className="font-mono text-[10px] text-[var(--d-muted)]">
              on push / edit
            </span>
          </div>
        </div>

        <div className="bg-[var(--d-surface)] p-3.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--d-muted)]">
            <span>Relay Health</span>
            {stats.errorCount > 0 ? (
              <AlertTriangle className="w-3.5 h-3.5 text-red-400" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--d-accent)]" aria-hidden="true" />
            )}
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span
              className={`text-sm font-semibold font-mono ${
                stats.errorCount > 0
                  ? 'text-red-400'
                  : stats.syncedCount > 0
                  ? 'text-[var(--d-accent)]'
                  : 'text-[var(--d-text)]'
              }`}
            >
              {stats.errorCount > 0
                ? `${stats.errorCount} Failing`
                : stats.syncedCount > 0
                ? 'All Healthy'
                : items.length > 0
                ? 'Standby'
                : 'Unlinked'}
            </span>
            <span className="font-mono text-[10px] text-[var(--d-muted)]">
              90s lease lock
            </span>
          </div>
        </div>

        <div className="bg-[var(--d-surface)] p-3.5">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--d-muted)]">
            <span>Crypto Boundary</span>
            <KeyRound className="w-3.5 h-3.5 text-[var(--d-accent)]" aria-hidden="true" />
          </div>
          <div className="mt-1.5">
            <span className="text-xs font-semibold font-mono text-[var(--d-text)] block">
              AES-256-GCM DEK
            </span>
            <span className="font-mono text-[10px] text-[var(--d-muted)] block truncate">
              AAD-bound · zeroed after push
            </span>
          </div>
        </div>
      </div>

      {/* ── Status / Error Alerts ─────────────────────────────────────────── */}
      <AnimatePresence mode="sync">
        {error && (
          <motion.div
            key="integration-error"
            initial={reducedMotion ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            role="alert"
            className="flex items-start justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-400"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError('')}
              className="text-red-400/80 hover:text-red-300 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}

        {message && (
          <motion.div
            key="integration-status"
            initial={reducedMotion ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            role="status"
            className="flex items-start justify-between gap-3 rounded-lg border border-[var(--d-accent-border)] bg-[var(--d-accent-soft)] px-4 py-3 text-xs text-[var(--d-accent)]"
          >
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{message}</span>
            </div>
            <button
              type="button"
              onClick={() => setMessage('')}
              className="text-[var(--d-accent)]/80 hover:text-[var(--d-accent)] cursor-pointer"
              aria-label="Dismiss status message"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Action Toolbar / Search & Filter ──────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {!connecting && (
            <button
              type="button"
              onClick={() => openBuilder('vercel')}
              disabled={anyBusy || !environments.length}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--d-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--d-accent-fg)] hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Connect Bridge
            </button>
          )}

          {items.length > 0 && (
            <div className="inline-flex items-center rounded-md border border-[var(--d-border)] bg-[var(--d-surface)] p-0.5 font-mono text-[11px]">
              {(
                [
                  { id: 'all', label: `All (${items.length})` },
                  { id: 'vercel', label: `Vercel (${stats.vercelCount})` },
                  { id: 'render', label: `Render (${stats.renderCount})` },
                  ...(stats.errorCount > 0
                    ? [{ id: 'error' as const, label: `Errors (${stats.errorCount})` }]
                    : []),
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterProvider(tab.id)}
                  className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                    filterProvider === tab.id
                      ? 'bg-[var(--d-accent-soft)] text-[var(--d-accent)] border border-[var(--d-accent-border)]'
                      : 'text-[var(--d-muted)] hover:text-[var(--d-text)] border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {items.length > 2 && (
          <div className="relative w-full sm:w-64">
            <Search
              className="w-3.5 h-3.5 text-[var(--d-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter bridge, env, or ID..."
              className="w-full rounded-md border border-[var(--d-border)] bg-[var(--d-surface)] pl-8 pr-3 py-1.5 font-mono text-xs text-[var(--d-text)] placeholder-[var(--d-muted)] focus:outline-none focus:border-[var(--d-accent)]"
            />
          </div>
        )}
      </div>

      {!environments.length && (
        <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] p-4 text-xs text-[var(--d-muted)]">
          Create an environment first in the{' '}
          <Link
            href={`/dashboard/projects/${projectId}/environments`}
            className="text-[var(--d-accent)] hover:underline font-medium"
          >
            Environments tab
          </Link>{' '}
          before connecting a cloud bridge.
        </div>
      )}

      {/* ── Interactive Conduit Builder ───────────────────────────────────── */}
      <AnimatePresence>
        {connecting && (
          <motion.form
            key="conduit-builder"
            method="post"
            onSubmit={handleConnect}
            initial={reducedMotion ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="rounded-lg border border-[var(--d-border-strong)] bg-[var(--d-surface)] overflow-hidden"
          >
            <input type="hidden" name="provider" value={provider} />

            {/* Builder Window Chrome */}
            <div className="flex items-center justify-between border-b border-[var(--d-border)] bg-[var(--d-elevated)] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-[var(--d-accent)]" aria-hidden="true" />
                <span className="font-mono text-xs font-medium text-[var(--d-text)]">
                  New Sealed Bridge
                </span>
                <span className="hidden sm:inline font-mono text-[10px] text-[var(--d-muted)]">
                  {'// verify connection & encrypt token once'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setConnecting(false)}
                disabled={isConnectingSubmit}
                className="text-[var(--d-muted)] hover:text-[var(--d-text)] p-1 rounded cursor-pointer"
                aria-label="Close bridge builder"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Live Route Topology Preview */}
              <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-bg)] p-4">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--d-muted)] mb-3">
                  <span>Live Route Preview</span>
                  <span>
                    {builderAutoSync ? 'Auto-sync armed' : 'Manual push'} &middot;{' '}
                    {builderPrune ? 'Prune orphaned keys' : 'Additive upsert'}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-3">
                  <div className="rounded-md border border-[var(--d-border)] bg-[var(--d-surface)] px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase text-[var(--d-muted)]">
                        CLOAK VAULT
                      </span>
                      {builderEnv?.protected && (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--d-accent)]">
                          <Shield className="w-2.5 h-2.5" aria-hidden="true" />
                          Protected
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[var(--d-text)] capitalize">
                        {builderEnv?.name ?? 'environment'}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--d-muted)] tabular-nums">
                        {builderEnv?.secretCount ?? 0} keys
                      </span>
                    </div>
                  </div>

                  <ConduitRail
                    status="SYNCED"
                    autoSync={builderAutoSync}
                    isSyncing={isConnectingSubmit}
                    reducedMotion={reducedMotion}
                  />

                  <div className="rounded-md border border-[var(--d-accent-border)] bg-[var(--d-accent-soft)] px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase text-[var(--d-accent)]">
                        <ProviderMark provider={provider} className="w-3 h-3" />
                        {PROVIDER_META[provider].label}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--d-muted)] truncate max-w-[140px]">
                        {previewName.trim() || 'bridge-name'}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[var(--d-text)] truncate">
                        {previewExternalId.trim() || (provider === 'vercel' ? 'prj_...' : 'srv-...')}
                      </span>
                      {provider === 'vercel' && (
                        <span className="font-mono text-[10px] text-[var(--d-accent)] shrink-0">
                          {builderTargets.length} {builderTargets.length === 1 ? 'target' : 'targets'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Step 1: Visual Provider Cards */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-[var(--d-text)]">
                  Destination Provider
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(['vercel', 'render'] as const).map((key) => {
                    const active = provider === key;
                    const meta = PROVIDER_META[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setProvider(key)}
                        className={`text-left rounded-lg border p-3.5 transition-all cursor-pointer ${
                          active
                            ? 'border-[var(--d-accent)] bg-[var(--d-accent-soft)]'
                            : 'border-[var(--d-border)] bg-[var(--d-bg)] hover:border-[var(--d-border-strong)]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`w-7 h-7 rounded-md border flex items-center justify-center ${
                                active
                                  ? 'border-[var(--d-accent-border)] bg-[var(--d-surface)] text-[var(--d-accent)]'
                                  : 'border-[var(--d-border)] bg-[var(--d-surface)] text-[var(--d-text)]'
                              }`}
                            >
                              <ProviderMark provider={key} className="w-3.5 h-3.5" />
                            </span>
                            <div>
                              <div className="text-xs font-semibold text-[var(--d-text)]">
                                {meta.label}
                              </div>
                              <div className="text-[11px] text-[var(--d-muted)]">
                                {meta.tagline}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`w-2 h-2 rounded-full ${
                              active ? 'bg-[var(--d-accent)]' : 'bg-[var(--d-border-strong)]'
                            }`}
                          />
                        </div>
                        <p className="mt-2 font-mono text-[10px] text-[var(--d-muted)]">
                          {meta.detail}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Bridge Metadata & Credentials */}
              <div className="grid gap-3.5 sm:grid-cols-2 text-xs">
                <label className="block">
                  <span className="text-[var(--d-text)] font-medium">Bridge Name</span>
                  <input
                    name="name"
                    value={previewName}
                    onChange={(e) => setPreviewName(e.target.value)}
                    placeholder={provider === 'vercel' ? 'e.g. web-production' : 'e.g. api-production'}
                    maxLength={80}
                    required
                    className="mt-1.5 block w-full rounded-md border border-[var(--d-border)] bg-[var(--d-bg)] px-3 py-2 text-xs text-[var(--d-text)] placeholder-[var(--d-muted)] focus:outline-none focus:border-[var(--d-accent)]"
                  />
                </label>

                <label className="block">
                  <span className="text-[var(--d-text)] font-medium">CLOAK-ENV Environment</span>
                  <select
                    name="environmentId"
                    value={effectiveEnvId}
                    onChange={(e) => setSelectedEnvId(e.target.value)}
                    required
                    className="mt-1.5 block w-full rounded-md border border-[var(--d-border)] bg-[var(--d-bg)] px-3 py-2 font-mono text-xs text-[var(--d-text)] focus:outline-none focus:border-[var(--d-accent)]"
                  >
                    {environments.map(({ id, name, secretCount, protected: isProtected }) => (
                      <option key={id} value={id}>
                        {name}
                        {typeof secretCount === 'number' ? ` (${secretCount} secrets)` : ''}
                        {isProtected ? ' [protected]' : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label key={`${provider}-id`} className="block">
                  <span className="text-[var(--d-text)] font-medium">
                    {PROVIDER_META[provider].idLabel}
                  </span>
                  <input
                    name="externalProjectId"
                    value={previewExternalId}
                    onChange={(e) => setPreviewExternalId(e.target.value)}
                    placeholder={PROVIDER_META[provider].idPlaceholder}
                    pattern="[A-Za-z0-9_-]+"
                    title="Letters, numbers, underscores, and hyphens only"
                    maxLength={256}
                    required
                    className="mt-1.5 block w-full rounded-md border border-[var(--d-border)] bg-[var(--d-bg)] px-3 py-2 font-mono text-xs text-[var(--d-text)] placeholder-[var(--d-muted)] focus:outline-none focus:border-[var(--d-accent)]"
                  />
                </label>

                {provider === 'vercel' && (
                  <label className="block">
                    <span className="text-[var(--d-text)] font-medium">
                      Vercel Team ID <span className="text-[var(--d-muted)] font-normal">(optional)</span>
                    </span>
                    <input
                      name="externalTeamId"
                      placeholder="team_xxxxxxxxx"
                      pattern="[A-Za-z0-9_-]+"
                      title="Letters, numbers, underscores, and hyphens only"
                      maxLength={256}
                      className="mt-1.5 block w-full rounded-md border border-[var(--d-border)] bg-[var(--d-bg)] px-3 py-2 font-mono text-xs text-[var(--d-text)] placeholder-[var(--d-muted)] focus:outline-none focus:border-[var(--d-accent)]"
                    />
                  </label>
                )}

                <label key={`${provider}-credential`} className="block sm:col-span-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--d-text)] font-medium">
                      {PROVIDER_META[provider].tokenLabel}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--d-accent)]">
                      <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                      Write-only &middot; DEK-sealed
                    </span>
                  </div>
                  <input
                    name="token"
                    type="password"
                    autoComplete="off"
                    placeholder={PROVIDER_META[provider].tokenPlaceholder}
                    maxLength={4096}
                    required
                    className="mt-1.5 block w-full rounded-md border border-[var(--d-border)] bg-[var(--d-bg)] px-3 py-2 font-mono text-xs text-[var(--d-text)] placeholder-[var(--d-muted)] focus:outline-none focus:border-[var(--d-accent)]"
                  />
                  <span className="mt-1 block text-[11px] text-[var(--d-muted)]">
                    Verified once against {PROVIDER_META[provider].label}, encrypted with your project DEK + bridge AAD, and cleared from the browser on submit.
                  </span>
                </label>
              </div>

              {/* Step 3: Targets & Relay Policy */}
              {provider === 'vercel' && (
                <TargetSelector
                  selected={builderTargets}
                  onToggle={(val) => toggleTarget(builderTargets, setBuilderTargets, val)}
                />
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <ToggleRow
                  name="autoSync"
                  checked={builderAutoSync}
                  onChange={setBuilderAutoSync}
                  title="Auto-sync on secret mutation"
                  description="Automatically relay updates whenever secrets in this environment are pushed via CLI or edited."
                />
                <ToggleRow
                  name="pruneMissing"
                  checked={builderPrune}
                  onChange={setBuilderPrune}
                  title="Prune removed Cloak keys"
                  description="Delete variables on the provider that were previously managed by this bridge once deleted here."
                  caution
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--d-border)]">
                <button
                  type="button"
                  onClick={() => setConnecting(false)}
                  disabled={isConnectingSubmit}
                  className="rounded-md border border-[var(--d-border)] bg-[var(--d-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--d-text)] hover:border-[var(--d-border-strong)] disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isConnectingSubmit}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--d-accent)] px-4 py-2 text-xs font-semibold text-[var(--d-accent-fg)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {isConnectingSubmit ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      Verifying &amp; Sealing...
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                      Verify &amp; Seal Bridge
                    </>
                  )}
                </button>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* ── Empty State Showcase ──────────────────────────────────────────── */}
      {items.length === 0 && !connecting && (
        <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] overflow-hidden">
          <div className="p-6 md:p-8 space-y-6">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--d-accent-border)] bg-[var(--d-accent-soft)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--d-accent)]">
                Zero-Drift Deployment Relay
              </div>
              <h3 className="mt-3 text-base font-semibold text-[var(--d-text)] tracking-tight">
                Push vault changes straight to your cloud runtime
              </h3>
              <p className="mt-1.5 text-xs text-[var(--d-muted)] leading-relaxed">
                Keep CLOAK-ENV as your single encrypted source of truth. Whenever you run{' '}
                <code className="font-mono text-[var(--d-text)] bg-[var(--d-elevated)] px-1.5 py-0.5 rounded border border-[var(--d-border)]">
                  cloak-env push
                </code>{' '}
                or restore a version, linked bridges automatically sync updated secrets into Vercel or Render.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {(['vercel', 'render'] as const).map((key) => {
                const meta = PROVIDER_META[key];
                return (
                  <div
                    key={key}
                    className="rounded-lg border border-[var(--d-border)] bg-[var(--d-bg)] p-4 flex flex-col justify-between gap-4 hover:border-[var(--d-border-strong)] transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-md border border-[var(--d-accent-border)] bg-[var(--d-accent-soft)] text-[var(--d-accent)] flex items-center justify-center">
                            <ProviderMark provider={key} className="w-4 h-4" />
                          </span>
                          <div>
                            <h4 className="text-xs font-semibold text-[var(--d-text)]">
                              {meta.label} Bridge
                            </h4>
                            <p className="text-[11px] text-[var(--d-muted)]">{meta.tagline}</p>
                          </div>
                        </div>
                      </div>
                      <p className="font-mono text-[11px] text-[var(--d-muted)] leading-relaxed">
                        {meta.detail}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!environments.length || anyBusy}
                      onClick={() => openBuilder(key)}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--d-border-strong)] bg-[var(--d-surface)] hover:border-[var(--d-accent-border)] hover:bg-[var(--d-accent-soft)] hover:text-[var(--d-accent)] px-3 py-2 text-xs font-medium text-[var(--d-text)] transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      Bridge to {meta.label}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── No Filter Results ─────────────────────────────────────────────── */}
      {items.length > 0 && filteredItems.length === 0 && (
        <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] p-6 text-center text-xs text-[var(--d-muted)]">
          No bridges match your current filter.
        </div>
      )}

      {/* ── Connected Bridge Pipeline Cards ──────────────────────────────── */}
      <div className="space-y-4">
        {filteredItems.map((integration) => {
          const isSyncing = syncingId === integration.id;
          const isSaving = savingId === integration.id;
          const isDeleting = deletingId === integration.id;
          const isEditing = editingId === integration.id;
          const sourceEnv = envMap.get(integration.environmentId);
          const flash = syncFlash[integration.id];
          const isError = integration.lastSyncStatus === 'ERROR';

          return (
            <article
              key={integration.id}
              className={`relative rounded-lg border bg-[var(--d-surface)] overflow-hidden transition-colors ${
                isError
                  ? 'border-red-500/35'
                  : integration.lastSyncStatus === 'SYNCED' && integration.autoSync
                  ? 'border-[var(--d-border)] hover:border-[var(--d-accent-border)]'
                  : 'border-[var(--d-border)] hover:border-[var(--d-border-strong)]'
              }`}
            >
              {/* Top status hairline */}
              <div
                className={`h-px w-full ${
                  isSyncing || (integration.lastSyncStatus === 'SYNCED' && integration.autoSync)
                    ? 'bg-[var(--d-accent)]/70'
                    : isError
                    ? 'bg-red-500/70'
                    : 'bg-transparent'
                }`}
              />

              <div className="p-4 sm:p-5 space-y-4">
                {/* Card Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-md border border-[var(--d-border)] bg-[var(--d-elevated)] text-[var(--d-text)] flex items-center justify-center shrink-0">
                      <ProviderMark provider={integration.provider} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-[var(--d-text)] truncate">
                          {integration.name}
                        </h3>
                        <span className="rounded border border-[var(--d-border)] bg-[var(--d-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--d-muted)]">
                          {PROVIDER_META[integration.provider].label}
                        </span>
                        <StatusBadge status={integration.lastSyncStatus} isSyncing={isSyncing} />
                        {flash && (
                          <span className="rounded border border-[var(--d-accent-border)] bg-[var(--d-accent-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--d-accent)]">
                            {flash}
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-[11px] text-[var(--d-muted)] truncate">
                        Bridge ID: {integration.id}
                      </p>
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={() => handleSync(integration)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[var(--d-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--d-accent-fg)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      {isSyncing ? 'Syncing…' : 'Sync Now'}
                    </button>

                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={() => openEditDrawer(integration)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer ${
                        isEditing
                          ? 'border-[var(--d-accent-border)] bg-[var(--d-accent-soft)] text-[var(--d-accent)]'
                          : 'border-[var(--d-border)] bg-[var(--d-elevated)] text-[var(--d-text)] hover:border-[var(--d-border-strong)]'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                      {isEditing ? 'Close' : 'Policy'}
                    </button>

                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={() => setDisconnecting(integration)}
                      aria-label={`Disconnect ${integration.name}`}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--d-border)] bg-[var(--d-bg)] px-2.5 py-1.5 text-xs text-red-400 hover:bg-red-500/10 hover:border-red-500/30 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">{isDeleting ? 'Removing…' : 'Disconnect'}</span>
                    </button>
                  </div>
                </div>

                {/* Conduit Topology Strip */}
                <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-bg)] p-3.5">
                  <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-3">
                    {/* Source Vault Node */}
                    <Link
                      href={`/dashboard/projects/${projectId}/environments/${integration.environmentId}/secrets`}
                      className="group rounded-md border border-[var(--d-border)] bg-[var(--d-surface)] hover:border-[var(--d-border-strong)] px-3.5 py-2.5 transition-colors block"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--d-muted)]">
                          Source Environment
                        </span>
                        {sourceEnv?.protected && (
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--d-accent)]">
                            <Shield className="w-2.5 h-2.5" aria-hidden="true" />
                            Protected
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold capitalize text-[var(--d-text)] group-hover:text-[var(--d-accent)] transition-colors">
                          {integration.environment.name}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--d-muted)] tabular-nums">
                          {typeof sourceEnv?.secretCount === 'number'
                            ? `${sourceEnv.secretCount} ${sourceEnv.secretCount === 1 ? 'key' : 'keys'}`
                            : 'Open vault →'}
                        </span>
                      </div>
                    </Link>

                    {/* Animated Conduit Rail */}
                    <ConduitRail
                      status={integration.lastSyncStatus}
                      autoSync={integration.autoSync}
                      isSyncing={isSyncing}
                      reducedMotion={reducedMotion}
                    />

                    {/* Destination Cloud Node */}
                    <div className="rounded-md border border-[var(--d-border)] bg-[var(--d-surface)] px-3.5 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--d-muted)]">
                          <ProviderMark provider={integration.provider} className="w-3 h-3 text-[var(--d-text)]" />
                          {PROVIDER_META[integration.provider].label} Target
                        </span>
                        {integration.externalTeamId && (
                          <span className="font-mono text-[10px] text-[var(--d-muted)] truncate max-w-[120px]">
                            {integration.externalTeamId}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[var(--d-text)] break-all">
                          {integration.externalProjectId}
                        </span>
                        {integration.externalTargets.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            {integration.externalTargets.map((target) => (
                              <span
                                key={target}
                                className="rounded border border-[var(--d-accent-border)] bg-[var(--d-accent-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--d-accent)]"
                              >
                                {target}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sync Error Callout */}
                {integration.lastSyncError && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-md border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{integration.lastSyncError}</span>
                    </div>
                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={() => handleSync(integration)}
                      className="font-mono text-[11px] font-medium px-2.5 py-1 rounded border border-red-500/40 bg-red-500/15 hover:bg-red-500/25 text-red-300 shrink-0 self-start sm:self-auto cursor-pointer disabled:opacity-50"
                    >
                      Retry Sync
                    </button>
                  </div>
                )}

                {/* Telemetry Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--d-muted)]">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {integration.lastSyncedAt ? (
                      <span title={formatUtc(integration.lastSyncedAt)}>
                        Last synced{' '}
                        <time dateTime={integration.lastSyncedAt} className="text-[var(--d-text)]">
                          {nowMs > 0
                            ? formatRelativeTime(integration.lastSyncedAt, nowMs)
                            : formatUtc(integration.lastSyncedAt)}
                        </time>
                        <span className="hidden sm:inline text-[var(--d-muted)]">
                          {' '}
                          ({formatUtc(integration.lastSyncedAt)})
                        </span>
                      </span>
                    ) : (
                      <span>Never synced yet — click Sync Now for initial push</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded border ${
                        integration.autoSync
                          ? 'border-[var(--d-accent-border)] bg-[var(--d-accent-soft)] text-[var(--d-accent)]'
                          : 'border-[var(--d-border)] bg-[var(--d-elevated)] text-[var(--d-muted)]'
                      }`}
                    >
                      auto-sync: {integration.autoSync ? 'on' : 'off'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border ${
                        integration.pruneMissing
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                          : 'border-[var(--d-border)] bg-[var(--d-elevated)] text-[var(--d-muted)]'
                      }`}
                    >
                      prune: {integration.pruneMissing ? 'on' : 'off'}
                    </span>
                  </div>
                </div>

                {/* Expandable Policy Drawer */}
                <AnimatePresence>
                  {isEditing && (
                    <motion.form
                      key={integration.updatedAt}
                      onSubmit={(event) => handleUpdate(event, integration)}
                      initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.18 }}
                      className="overflow-hidden border-t border-[var(--d-border)] pt-4 space-y-4"
                    >
                      {integration.provider === 'vercel' && (
                        <TargetSelector
                          selected={editTargets}
                          onToggle={(val) => toggleTarget(editTargets, setEditTargets, val)}
                        />
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <ToggleRow
                          name="autoSync"
                          checked={editAutoSync}
                          onChange={setEditAutoSync}
                          title="Auto-sync on secret mutation"
                          description="Automatically push when secrets in this environment are updated."
                        />
                        <ToggleRow
                          name="pruneMissing"
                          checked={editPrune}
                          onChange={setEditPrune}
                          title="Prune removed Cloak keys"
                          description="Remove keys from the provider once deleted from CLOAK-ENV."
                          caution
                        />
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          disabled={isSaving}
                          className="rounded-md border border-[var(--d-border)] bg-[var(--d-elevated)] px-3 py-1.5 text-xs text-[var(--d-text)] disabled:opacity-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSaving}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--d-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--d-accent-fg)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                        >
                          {isSaving ? 'Saving…' : 'Save Policy'}
                        </button>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
