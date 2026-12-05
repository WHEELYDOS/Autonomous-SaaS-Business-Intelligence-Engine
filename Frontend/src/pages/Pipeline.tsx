import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  CircleDashed,
  Database,
  Loader2,
  Play,
  RefreshCw,
  Server,
  XCircle,
} from 'lucide-react'
import {
  agents as mockAgents,
  canonicalFields,
  dataQuality,
  dataSources,
  runHistory as mockRuns,
  schemaMappings,
} from '@/data/mock'
import { api, type PipelineData, type RunRecord } from '@/lib/api'
import { fmtInt } from '@/lib/format'
import { useApp } from '@/state/AppState'
import { useDemoState } from '@/state/DemoState'
import { getDemoPipelineStatus } from '@/data/demoFullData'
import DataTable from '@/components/DataTable'
import {
  Button,
  Select,
  StatusPill,
  cx,
} from '@/components/ui'

export default function Pipeline() {
  const { state, realtime, refresh, toast } = useApp()
  const { demoMode, currentDay } = useDemoState()
  const [schedule, setSchedule] = useState('daily-06')
  const [mappings, setMappings] = useState(schemaMappings)
  const [meta, setMeta] = useState<PipelineData | null>(null)
  const [runs, setRuns] = useState<RunRecord[]>([])
  const loading = state.lastRun.loading

  useEffect(() => {
    api.pipelineMetadata().then(setMeta).catch(() => {})
    api.runs().then(setRuns).catch(() => {})
  }, [state.lastRun.label, realtime?.kpis?.total_events_emitted])

  // Use demo data if in demo mode
  const demoPipeline = demoMode ? getDemoPipelineStatus(currentDay) : []

  const liveAgents = realtime?.agents ?? []
  const stageList = demoMode
    ? demoPipeline.map((a) => ({
        id: a.agentName,
        name: a.agentName,
        short: a.agentName.replace(' Agent', ''),
        status: a.status === 'running' ? 'running' : a.status === 'completed' ? 'ok' : 'idle',
        duration: a.duration,
        detail: `${fmtInt(a.recordsProcessed)} records · ${a.lastRun}`,
      }))
    : liveAgents.length > 0
    ? [
        {
          id: 'ingest',
          name: 'Event Stream & Canonical Ingestion',
          short: 'Ingestion',
          status: realtime?.simulation?.is_running ? 'ok' : 'idle',
          duration: '1s tick',
          detail: `${fmtInt(realtime?.kpis?.total_events_emitted ?? 0)} live events`,
        },
        ...liveAgents.map((a) => ({
          id: a.name,
          name: a.name,
          short: a.name.replace(' Agent', ''),
          status: a.status === 'running' ? 'running' : a.status === 'error' ? 'failed' : 'ok',
          duration: a.duration_s ? `${a.duration_s}s` : 'ready',
          detail: a.detail,
        })),
      ]
    : (meta?.agents ?? mockAgents).map((a: any) => ({
        id: a.id,
        name: a.name,
        short: a.short,
        status: a.status ?? 'ok',
        duration: a.duration,
        detail: '',
      }))

  const activeCount = demoMode
    ? demoPipeline.filter((a) => a.status !== 'idle').length
    : (liveAgents.filter((a) => a.status !== 'error').length || 5)
  const totalRecords = demoMode
    ? (demoPipeline[0]?.recordsProcessed ?? 2450)
    : (realtime?.kpis?.business?.total_customers ?? meta?.n_records ?? 7043)
  const totalDuration = demoMode
    ? '15.7s'
    : (meta?.total_duration || '25.1s')

  return (
    <div className="col-span-12 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-white">Data Pipeline & Multi-Speed Orchestrator</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400 border border-emerald-500/20">
              <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {activeCount} of 5 Agents Active
            </span>
          </div>
          <p className="mt-1 text-xs text-[#8f9bc3]">
            Staggered real-time execution: 1s KPIs, 1–3s events, 5–10s Behavior & Churn agents, 20s+ Causal DML on new evidence.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Select
            label="Schedule"
            value={schedule}
            onChange={(v) => {
              setSchedule(v)
              toast({ tone: 'success', title: 'Schedule updated' })
            }}
            options={[
              { value: 'daily-06', label: 'Continuous (Multi-speed)' },
              { value: 'twice', label: 'Twice daily (06:00, 18:00)' },
              { value: 'manual', label: 'Manual only' },
            ]}
          />
          <Button
            variant="primary"
            size="sm"
            onClick={refresh}
            disabled={loading}
            icon={loading ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
          >
            {loading ? 'Refreshing…' : 'Sync Cache'}
          </Button>
        </div>
      </div>

      {/* 4 Insight KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">Agent Health</span>
            <CheckCircle2 size={14} className="text-emerald-400" />
          </div>
          <div className="mt-3">
            <span className="text-2xl font-bold tracking-tight text-emerald-400 block">
              {Math.round((activeCount / 5) * 100)}% Healthy
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-400">{activeCount} of 5 Agents Ready</span>
            <span className="text-[#8f9bc3]">Live Loop</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">Last Pipeline Cycle</span>
            <RefreshCw size={14} className="text-blue-400" />
          </div>
          <div className="mt-3">
            <span className="text-2xl font-bold tracking-tight text-white block">{totalDuration}</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-blue-400">Staggered Workers</span>
            <span className="text-[#8f9bc3]">Non-blocking</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">Customer Records</span>
            <Database size={14} className="text-blue-400" />
          </div>
          <div className="mt-3">
            <span className="text-2xl font-bold tracking-tight text-white block">{fmtInt(totalRecords)} Records</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-400">CanonicalRecord</span>
            <span className="text-[#8f9bc3]">+{realtime?.kpis?.business?.new_signups ?? 0} signups</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">Events Streamed</span>
            <Server size={14} className="text-blue-400" />
          </div>
          <div className="mt-3">
            <span className="text-2xl font-bold tracking-tight text-white block">
              {fmtInt(realtime?.kpis?.total_events_emitted ?? 0)}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-blue-400">SQLite Persisted</span>
            <span className="text-[#8f9bc3]">Indexed Stream</span>
          </div>
        </div>
      </div>

      {/* Live 6-Stage Agent Stepper */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm">
        <div className="pb-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">Live Multi-Agent Pipeline Execution</h2>
            <p className="text-xs text-[#8f9bc3] mt-0.5">
              Real-time status of ingestion, segmentation, Cox PH churn scoring, DoubleML causal inference, strategy, and action execution.
            </p>
          </div>
          <span className="text-xs text-[#8f9bc3]">
            Clock: <strong className="text-white font-mono">{realtime?.display_clock ?? '--:--:--'}</strong>
          </span>
        </div>

        <ol className="mt-5 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {stageList.map((a, i) => (
            <li
              key={a.id}
              className={cx(
                'rounded-xl border p-3.5 transition-all',
                a.status === 'failed'
                  ? 'border-rose-500/40 bg-rose-500/10'
                  : a.status === 'running'
                  ? 'border-blue-500/60 bg-[#1e254e]'
                  : 'border-white/10 bg-[#121633]',
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono text-[#8f9bc3]">Stage 0{i + 1}</span>
                <span>
                  {a.status === 'ok' ? (
                    <CheckCircle2 size={14} className="text-emerald-400" />
                  ) : a.status === 'failed' ? (
                    <XCircle size={14} className="text-rose-400" />
                  ) : a.status === 'running' ? (
                    <Loader2 size={14} className="animate-spin text-blue-400" />
                  ) : (
                    <CircleDashed size={14} className="text-[#5e6b94]" />
                  )}
                </span>
              </div>
              <h3 className="mt-2 text-xs font-bold text-white truncate">{a.short}</h3>
              <p className="text-[11px] text-[#8f9bc3] truncate">{a.detail || a.name}</p>
              <div className="mt-2 pt-2 border-t border-white/5 text-[10px] font-mono text-[#5e6b94]">
                {a.status === 'running' ? 'Processing…' : a.duration}
              </div>
            </li>
          ))}
        </ol>
      </div>

      {/* Connected Sources */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm">
        <div className="pb-4 border-b border-white/10">
          <h2 className="text-base font-bold text-white tracking-tight">Ingestion Sources & Adapters</h2>
          <p className="text-xs text-[#8f9bc3] mt-0.5">Canonical data sources feeding live customer telemetry.</p>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {dataSources.map((s) => (
            <div key={s.name} className="rounded-xl border border-white/10 bg-[#121633] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white">{s.name}</span>
                <StatusPill status={s.status} />
              </div>
              <p className="text-[11px] text-[#8f9bc3]">{s.vendor}</p>
              <p className="text-[10px] text-[#5e6b94] pt-2 border-t border-white/5">{s.detail}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Data Quality Health */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {dataQuality.map((q) => (
          <div key={q.label} className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
            <div className="flex items-center justify-between text-[#8f9bc3]">
              <span className="text-xs font-semibold text-white/90">{q.label}</span>
              {q.tone === 'good' ? (
                <CheckCircle2 size={14} className="text-emerald-400" />
              ) : (
                <XCircle size={14} className="text-amber-400" />
              )}
            </div>
            <div className="mt-3">
              <span className="text-2xl font-bold tracking-tight text-white">{q.value}</span>
            </div>
            <div className="mt-2 text-xs text-[#8f9bc3]">
              <span>{q.hint}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Schema Mapping & Run History */}
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm">
          <div className="pb-4 border-b border-white/10">
            <h2 className="text-base font-bold text-white tracking-tight">Canonical Schema Normalization</h2>
            <p className="text-xs text-[#8f9bc3] mt-0.5">
              How source event properties map to CanonicalRecord fields expected by ML models.
            </p>
          </div>
          <div className="pt-3">
            <DataTable
              caption="Schema mapping"
              dense
              rows={mappings}
              rowKey={(r) => `${r.source}-${r.field}`}
              columns={[
                { key: 'src', header: 'Adapter Source', render: (r) => <span className="text-white/80">{r.source}</span> },
                { key: 'field', header: 'Raw Field', mono: true, render: (r) => <span className="font-mono text-xs text-[#00e5ff]">{r.field}</span> },
                {
                  key: 'canon',
                  header: 'Canonical Field',
                  render: (r) => (
                    <Select
                      label={`Canonical field for ${r.field}`}
                      value={r.canonical}
                      onChange={(v) => {
                        setMappings((m) => m.map((x) => (x === r ? { ...x, canonical: v, match: 'OK' as const } : x)))
                        toast({ tone: 'success', title: 'Mapping updated', body: `${r.field} → ${v}. Applies next cycle.` })
                      }}
                      options={canonicalFields.map((f) => ({ value: f, label: f }))}
                    />
                  ),
                },
                {
                  key: 'match',
                  header: 'Validation',
                  render: (r) => <StatusPill status={r.match === 'Needs review' ? 'Warning' : 'OK'} label={r.match} />,
                },
              ]}
            />
          </div>
        </div>

        <div className="col-span-12 lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm">
          <div className="pb-4 border-b border-white/10">
            <h2 className="text-base font-bold text-white tracking-tight">Recent ML Execution Runs</h2>
            <p className="text-xs text-[#8f9bc3] mt-0.5">Persisted SQLite run history & timings.</p>
          </div>
          <ul className="mt-3 divide-y divide-white/5">
            {(runs.length > 0 ? runs : mockRuns.map((r) => ({
              run_id: r.id,
              started_at: r.started,
              duration_seconds: null,
              status: r.status,
              note: r.note,
              n_records: 7043,
            }))).map((r: any) => (
              <li key={r.run_id} className="py-3 flex items-start gap-3">
                <span className="mt-0.5">
                  {String(r.status).toLowerCase() === 'ok' ? (
                    <CheckCircle2 size={15} className="text-emerald-400" />
                  ) : (
                    <XCircle size={15} className="text-rose-400" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">{String(r.started_at).slice(0, 19).replace('T', ' ')}</span>
                    <span className="text-xs font-mono text-[#8f9bc3]">
                      {r.duration_seconds ? `${r.duration_seconds.toFixed(1)}s` : ''}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#8f9bc3] mt-0.5">{r.note}</p>
                  <span className="font-mono text-[10px] text-[#5e6b94]">{r.run_id}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
