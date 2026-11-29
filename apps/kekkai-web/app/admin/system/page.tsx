import { getAdminSystemInfo } from '../../actions';
import { Cpu, Server, Database, KeyRound, Clock } from 'lucide-react';

export default async function AdminSystemPage() {
  const data = await getAdminSystemInfo().catch(() => null);
  const sys = data?.system || {
    nodeVersion: process.version,
    platform: process.platform,
    uptimeSeconds: 0,
    databaseStatus: 'unknown',
    activeKekVersion: 'v1',
    environment: 'development',
    timestamp: new Date().toISOString(),
    memoryUsage: {},
  };

  const formatUptime = (seconds: number) => {
    const d = Math.floor(seconds / (3600 * 24));
    const h = Math.floor((seconds % (3600 * 24)) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    return `${d}d ${h}h ${m}m ${s}s`;
  };

  const formatMB = (bytes?: number) => {
    if (!bytes) return '—';
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 font-mono text-xs text-violet-400 font-semibold uppercase tracking-wider mb-2">
          <Cpu className="w-4 h-4" />
          <span>Infrastructure Telemetry</span>
        </div>
        <h1 className="text-2xl font-medium tracking-tight text-[#EDEDED]">
          System Health & Environment
        </h1>
        <p className="mt-1 text-sm text-[#8A8A8F]">
          Runtime environment, database connection pool status, and cryptographic key ring parameters.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded border border-white/[.08] bg-[#0d0d0e] space-y-2">
          <div className="flex items-center gap-2 text-violet-400 font-mono text-xs font-semibold">
            <Database className="w-4 h-4" />
            <span>Database Pool</span>
          </div>
          <div className="text-xl font-bold font-mono text-[#7CFFB2] uppercase">
            {sys.databaseStatus}
          </div>
          <p className="text-[11px] font-mono text-[#8A8A8F]">
            Neon Serverless PostgreSQL (Prisma Pg adapter)
          </p>
        </div>

        <div className="p-5 rounded border border-white/[.08] bg-[#0d0d0e] space-y-2">
          <div className="flex items-center gap-2 text-emerald-400 font-mono text-xs font-semibold">
            <KeyRound className="w-4 h-4" />
            <span>Active KEK</span>
          </div>
          <div className="text-xl font-bold font-mono text-[#EDEDED]">
            {sys.activeKekVersion}
          </div>
          <p className="text-[11px] font-mono text-[#8A8A8F]">
            Master Key Encryption Key (AES-256)
          </p>
        </div>

        <div className="p-5 rounded border border-white/[.08] bg-[#0d0d0e] space-y-2">
          <div className="flex items-center gap-2 text-sky-400 font-mono text-xs font-semibold">
            <Server className="w-4 h-4" />
            <span>Node Runtime</span>
          </div>
          <div className="text-xl font-bold font-mono text-[#EDEDED]">
            {sys.nodeVersion}
          </div>
          <p className="text-[11px] font-mono text-[#8A8A8F]">
            OS: {sys.platform} ({sys.environment})
          </p>
        </div>

        <div className="p-5 rounded border border-white/[.08] bg-[#0d0d0e] space-y-2">
          <div className="flex items-center gap-2 text-amber-400 font-mono text-xs font-semibold">
            <Clock className="w-4 h-4" />
            <span>API Uptime</span>
          </div>
          <div className="text-xl font-bold font-mono text-[#EDEDED]">
            {formatUptime(sys.uptimeSeconds)}
          </div>
          <p className="text-[11px] font-mono text-[#8A8A8F]">
            Continuous process availability
          </p>
        </div>
      </div>

      {/* Memory Diagnostics */}
      <div className="p-6 rounded border border-white/[.08] bg-[#0d0d0e] space-y-4">
        <h2 className="text-base font-medium text-[#EDEDED]">Process Memory Footprint</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 font-mono text-xs">
          <div className="p-3 rounded border border-white/[.06] bg-white/[.02]">
            <span className="text-[#8A8A8F] block text-[11px]">RSS</span>
            <span className="text-base font-semibold text-[#EDEDED] mt-1 block">
              {formatMB(sys.memoryUsage?.rss)}
            </span>
          </div>
          <div className="p-3 rounded border border-white/[.06] bg-white/[.02]">
            <span className="text-[#8A8A8F] block text-[11px]">Heap Total</span>
            <span className="text-base font-semibold text-[#EDEDED] mt-1 block">
              {formatMB(sys.memoryUsage?.heapTotal)}
            </span>
          </div>
          <div className="p-3 rounded border border-white/[.06] bg-white/[.02]">
            <span className="text-[#8A8A8F] block text-[11px]">Heap Used</span>
            <span className="text-base font-semibold text-[#EDEDED] mt-1 block">
              {formatMB(sys.memoryUsage?.heapUsed)}
            </span>
          </div>
          <div className="p-3 rounded border border-white/[.06] bg-white/[.02]">
            <span className="text-[#8A8A8F] block text-[11px]">External</span>
            <span className="text-base font-semibold text-[#EDEDED] mt-1 block">
              {formatMB(sys.memoryUsage?.external)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
