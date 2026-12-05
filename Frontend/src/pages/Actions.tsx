import { useEffect, useState } from 'react'
import {
  Activity,
  FileJson,
  PauseCircle,
  PlayCircle,
  RotateCw,
} from 'lucide-react'
import {
  actionStats as mockStats,
  experiment as mockExperiment,
  outcome as mockOutcome,
  segmentById,
  type ActionLogRow,
  type SegmentId,
} from '@/data/mock'
import { api, type ActionsData } from '@/lib/api'
import { fmtInt } from '@/lib/format'
import { useApp } from '@/state/AppState'
import { useDemoState } from '@/state/DemoState'
import { getDemoActions } from '@/data/demoFullData'
import DataTable from '@/components/DataTable'
import { Modal } from '@/components/Overlay'
import { OutcomeChart, VariantBars } from '@/components/charts'
import {
  ActionTypeTag,
  Button,
  SegmentChip,
  StatusPill,
  Switch,
  cx,
} from '@/components/ui'

export default function Actions() {
  const { state, realtime, retry, setAutomation, toast } = useApp()
  const { demoMode, currentDay } = useDemoState()
  const [payload, setPayload] = useState<ActionLogRow | null>(null)
  const [actionsData, setActionsData] = useState<ActionsData | null>(null)
  const [, setDemoTick] = useState(0)
  const loading = state.lastRun.loading
  const paused = state.automation === 'paused'

  useEffect(() => {
    if (!demoMode) return
    const bump = () => setDemoTick((t) => t + 1)
    window.addEventListener('demo-approval-added', bump)
    window.addEventListener('demo-day-changed', bump)
    window.addEventListener('demo-reset', bump)
    return () => {
      window.removeEventListener('demo-approval-added', bump)
      window.removeEventListener('demo-day-changed', bump)
      window.removeEventListener('demo-reset', bump)
    }
  }, [demoMode])

  useEffect(() => {
    api.actions().then(setActionsData).catch(() => {})
  }, [state.log.length, realtime?.kpis?.experiment?.treatment_count])

  // Use demo data in demo mode, otherwise use real data
  const demoRawActions = demoMode ? getDemoActions(currentDay) : []
  const demoActions: ActionLogRow[] = demoRawActions.map((a) => ({
        id: a.id,
        time: a.time,
        recommendation: a.recommendation,
        recId: a.recId,
        type: a.type,
        segment: a.segment,
        approvedBy: a.approvedBy,
        status: a.status,
        accounts: a.accounts,
        result: a.result,
        payload: {
          demo: true,
          recommendation_id: a.recId,
          segment: a.segment,
          accounts: a.accounts,
          status: a.status,
          result: a.result ?? null,
        },
      }))
  const allRows: ActionLogRow[] = demoMode ? demoActions : state.log
  const rows = state.segmentFilter === 'all' ? allRows : allRows.filter((r) => r.segment === state.segmentFilter)

  const demoExecuted = demoRawActions.filter((a) => a.status === 'Executed').length
  const demoMrrSaved = demoRawActions.reduce((s, a) => s + a.mrrSaved, 0)
  const demoStats = [
    { label: 'Approved actions (demo)', value: String(demoRawActions.length), hint: 'Recommendations approved in the current demo run.' },
    { label: 'Completed executions', value: String(demoExecuted), hint: `${demoExecuted} of ${demoRawActions.length} actions completed.` },
    { label: 'Accounts enrolled', value: fmtInt(demoRawActions.reduce((s, a) => s + a.accounts, 0)), hint: 'Total target cohort across approved campaigns.' },
    { label: 'MRR protected (demo)', value: `$${fmtInt(demoMrrSaved)}`, hint: 'Estimated monthly revenue protected across active/completed campaigns.' },
  ]
  const stats = demoMode ? demoStats : (actionsData?.stats?.length ? actionsData.stats : mockStats)
  const exp = realtime?.kpis?.experiment
  const hasRealExperiment = Boolean(exp && (exp.treatment_count > 0 || exp.control_count > 0))

  const experimentDisplay = hasRealExperiment && exp
    ? {
        name: 'Retention Intervention vs Control Holdout',
        segment: 'smb' as SegmentId,
        day: 1,
        duration: 14,
        metric: 'Observed post-intervention retention rate across Treatment vs Control cohorts',
        variants: [
          { name: 'Treatment (Intervention)', value: exp.treatment_retention_rate, accounts: exp.treatment_count },
          { name: 'Control (Holdout)', value: exp.control_retention_rate, accounts: exp.control_count },
        ],
        diff: exp.measured_lift_pts,
        verdict: exp.measured_lift_pts > 0 ? 'Positive retention lift' : 'Collecting outcomes',
        p: 'live',
      }
    : mockExperiment

  return (
    <div className="col-span-12 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-white">Action Execution & Audit Log</h1>
            <span
              className={cx(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border',
                paused
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
              )}
            >
              <span className={cx('size-1.5 rounded-full', paused ? 'bg-amber-400' : 'bg-emerald-400 animate-pulse')} />
              Action Agent {paused ? 'Paused' : 'Active'}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#8f9bc3]">
            Verified audit trail of executed retention workflows, safety policies, and Treatment vs. Control outcomes.
          </p>
        </div>
      </div>

      {/* 4 Stat KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm"
          >
            <div className="flex items-center justify-between text-[#8f9bc3]">
              <span className="text-xs font-semibold text-white/90">{s.label}</span>
              <Activity size={14} className="text-blue-400" />
            </div>
            <div className="mt-3">
              <span className="text-2xl font-bold tracking-tight text-white">{s.value}</span>
            </div>
            <div className="mt-2 text-xs text-[#8f9bc3]">
              <span>{s.hint}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Automation Control Banner */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className={cx(
              'size-10 rounded-xl flex items-center justify-center shrink-0 border',
              paused
                ? 'border-amber-500/30 bg-amber-500/15 text-amber-300'
                : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
            )}
          >
            {paused ? <PauseCircle size={20} /> : <PlayCircle size={20} />}
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">
              Safe Action Dispatch is {paused ? 'Paused' : 'Enabled'} ({state.mode.toUpperCase()})
            </h3>
            <p className="text-xs text-[#8f9bc3] mt-0.5">
              {paused
                ? 'Approved actions remain queued in safety buffer until unpaused.'
                : 'Low-risk alerts/experiments & HITL-approved discounts are executed with full verification and audit logs.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-xs text-[#8f9bc3]">
            <span>Auto-Dispatch</span>
            <Switch
              checked={!paused}
              label="Run approved actions automatically"
              onChange={(v) => {
                setAutomation(v ? 'on' : 'paused')
                toast({ tone: 'info', title: v ? 'Automation enabled' : 'Automation paused' })
              }}
            />
          </div>
        </div>
      </div>

      {/* Main Execution Log Table */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm">
        <div className="pb-4 border-b border-white/10">
          <h2 className="text-base font-bold text-white tracking-tight">Execution Audit Log</h2>
          <p className="text-xs text-[#8f9bc3] mt-0.5">
            Immutable record of verified retention interventions dispatched through Action Agent adapters.
          </p>
        </div>

        <div className="pt-3">
          <DataTable<ActionLogRow>
            caption="Execution log"
            loading={loading}
            rows={rows}
            rowKey={(r) => r.id}
            columns={[
              { key: 'time', header: 'Timestamp', width: '110px', render: (r) => <span className="text-[#8f9bc3]">{r.time}</span> },
              {
                key: 'rec',
                header: 'Executed Intervention',
                render: (r) => (
                  <div>
                    <span className="block font-semibold text-white">{r.recommendation}</span>
                    {r.segment && typeof r.segment === 'string' && r.segment in segmentById ? (
                      <span className="mt-0.5 flex items-center gap-1.5 text-xs text-[#8f9bc3]">
                        <span className="size-1.5 rounded-full" style={{ background: segmentById[r.segment as SegmentId].color }} aria-hidden />
                        {segmentById[r.segment as SegmentId].name}
                      </span>
                    ) : null}
                  </div>
                ),
              },
              { key: 'type', header: 'Channel', render: (r) => <ActionTypeTag type={r.type} /> },
              { key: 'by', header: 'Policy / Approver', render: (r) => <span className="text-white/80">{r.approvedBy}</span> },
              {
                key: 'status',
                header: 'Verification Status',
                render: (r) => (
                  <div className="flex flex-col items-start gap-1">
                    <StatusPill status={r.status} />
                    {r.status === 'Failed' && <span className="text-[10px] text-rose-400">{r.error}</span>}
                  </div>
                ),
              },
              { key: 'acc', header: 'Cohort Enrolled', align: 'right', render: (r) => <span className="font-semibold text-white">{fmtInt(r.accounts)}</span> },
              {
                key: 'act',
                header: <span className="sr-only">Actions</span>,
                align: 'right',
                render: (r) => (
                  <div className="flex justify-end gap-2">
                    {r.status === 'Failed' && (
                      <Button size="sm" variant="secondary" icon={<RotateCw size={13} />} onClick={() => retry(r.id)}>
                        Retry
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPayload(r)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#121633] px-2.5 py-1 text-xs text-[#8f9bc3] hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <FileJson size={13} />
                      <span>Payload</span>
                    </button>
                  </div>
                ),
              },
            ]}
          />
        </div>
      </div>

      {/* Split Grid: Treatment vs Control Experiment & Measured Churn Outcome */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm">
          <div className="pb-3 border-b border-white/10 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">{experimentDisplay.name}</h2>
              <div className="flex items-center gap-2 mt-0.5 text-xs text-[#8f9bc3]">
                <span>{hasRealExperiment ? 'Live Treatment vs Control Cohort' : 'Reference Experiment'}</span>
              </div>
            </div>
            <StatusPill status="Running" />
          </div>

          <div className="mt-4 space-y-4">
            <p className="text-xs text-[#8f9bc3]">{experimentDisplay.metric}</p>
            <VariantBars variants={experimentDisplay.variants} color="#3b82f6" />

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-center justify-between text-xs text-emerald-300">
              <span className="font-bold text-sm">
                {experimentDisplay.diff >= 0 ? '+' : ''}{experimentDisplay.diff} pts lift
              </span>
              <span>vs control ({experimentDisplay.verdict})</span>
              <span className="font-mono text-[#8f9bc3]">
                {hasRealExperiment && exp ? `${exp.treatment_retained}/${exp.treatment_count} retained` : `p = ${experimentDisplay.p}`}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm">
          <div className="pb-3 border-b border-white/10 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">Post-Launch Outcome Tracking</h2>
              <div className="flex items-center gap-2 mt-0.5 text-xs text-[#8f9bc3]">
                <SegmentChip id={mockOutcome.segment} />
                <span>Retention recovery vs untreated control</span>
              </div>
            </div>
            <StatusPill status="Executed" label={hasRealExperiment ? 'Tracking Live' : 'Reference Sample'} />
          </div>

          <div className="mt-4 space-y-3">
            <OutcomeChart data={mockOutcome.series} color={segmentById[mockOutcome.segment].color} />
            <p className="text-xs text-[#8f9bc3] pt-2 border-t border-white/5">
              {hasRealExperiment && exp ? (
                <>
                  Treatment retention is currently <strong className="text-emerald-400">{exp.treatment_retention_rate}%</strong> ({exp.treatment_retained} accounts) compared to <strong className="text-white">{exp.control_retention_rate}%</strong> in the untreated Control holdout ({exp.control_count} accounts).
                </>
              ) : (
                <>
                  Target segment churn fell from <strong className="text-white">{mockOutcome.before}%</strong> to{' '}
                  <strong className="text-emerald-400">{mockOutcome.after}%</strong> while control stayed at{' '}
                  <strong className="text-white">{mockOutcome.control}%</strong>.
                </>
              )}
            </p>
          </div>
        </div>
      </div>

      <Modal
        open={Boolean(payload)}
        onClose={() => setPayload(null)}
        width={600}
        title="Action Execution Payload"
        description={payload && `${payload.recommendation} · ${payload.status}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                navigator.clipboard?.writeText(JSON.stringify(payload?.payload, null, 2)).catch(() => {})
                toast({ tone: 'success', title: 'Payload JSON copied' })
              }}
            >
              Copy JSON
            </Button>
            <Button variant="primary" onClick={() => setPayload(null)}>
              Close
            </Button>
          </div>
        }
      >
        <pre className="rounded-xl border border-white/10 bg-[#0f142b] p-4 text-xs font-mono text-white/90 overflow-x-auto max-h-[350px]">
          {JSON.stringify(payload?.payload, null, 2)}
        </pre>
      </Modal>
    </div>
  )
}
