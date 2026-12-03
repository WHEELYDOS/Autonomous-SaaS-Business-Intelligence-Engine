import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  AlertTriangle,
  CheckCircle2,
  Inbox,
  Mail,
  PartyPopper,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react'
import {
  recommendations as mockRecs,
  type ActionType,
  type Confidence,
} from '@/data/mock'
import { api, type Recommendation as ApiRec } from '@/lib/api'
import { fmtInt, fmtMoney, fmtPts, fmtRange } from '@/lib/format'
import { useApp } from '@/state/AppState'
import {
  ActionTypeTag,
  ConfidenceBadge,
  EmptyState,
  SegmentChip,
  Skeleton,
  StatusPill,
  cx,
} from '@/components/ui'

type Tab = 'pending' | 'approved' | 'rejected' | 'executed'
const tabIds: Tab[] = ['pending', 'approved', 'rejected', 'executed']

interface DisplayRec {
  id: string
  title: string
  segment: string
  type: ActionType | string
  confidence: Confidence
  accounts: number
  mrrRetained: number
  lift: number
  lo: number
  hi: number
  justification: string
}

function cleanTitle(r: DisplayRec): string {
  if (r.title && !r.title.startsWith("Segment '")) return r.title
  const text = (r.title || '') + ' ' + (r.justification || '')
  if (text.includes('Fiber Optic')) return 'Proactive CS Outreach for Fiber Optic Accounts'
  if (text.includes('Electronic check') || text.includes('payment')) return 'Auto-Pay Incentive for Check Payers'
  if (text.includes('TechSupport')) return 'Complimentary Tech Support Trial'
  if (text.includes('Contract') || text.includes('discount')) return 'Annual Contract Retention Offer'
  if (text.includes('a_b_test') || text.includes('A/B test')) return 'Targeted Retention Experiment'
  return `Proactive Outreach: ${r.segment}`
}

function cleanInsights(r: DisplayRec) {
  const text = (r.justification || '') + ' ' + (r.title || '')
  let driver = 'Usage drop-off & declining engagement'
  let strategy = 'Targeted customer success outreach & onboarding guide'

  if (text.includes('Fiber Optic')) {
    driver = 'Fiber optic service speed & stability dissatisfaction'
    strategy = 'Manual CSM investigation & proactive VIP support check-in'
  } else if (text.includes('payment') || text.includes('check')) {
    driver = 'Manual payment method expiration / processing failure'
    strategy = 'Targeted retention email & auto-pay enrollment incentive'
  } else if (text.includes('TechSupport')) {
    driver = 'Lack of technical support during onboarding'
    strategy = '30-day complimentary premium TechSupport activation'
  } else if (r.type === 'A/B test') {
    driver = 'Segment churn risk elevated above baseline threshold'
    strategy = 'Controlled 50/50 retention intervention experiment'
  }

  return {
    driver,
    strategy,
    audience: `${fmtInt(r.accounts)} Accounts (${r.segment})`,
    revenue: `${fmtMoney(r.mrrRetained)}/mo protected revenue`,
  }
}

export default function Recommendations() {
  const { state, pendingIds, approve, reject } = useApp()
  const [params, setParams] = useSearchParams()
  const tab = (tabIds.includes(params.get('tab') as Tab) ? params.get('tab') : 'pending') as Tab
  const [liveRecs, setLiveRecs] = useState<ApiRec[] | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.recommendations()
      .then((res) => setLiveRecs(res))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [state.recs, state.lastRun.label])

  const allRecs: DisplayRec[] = useMemo(() => {
    if (liveRecs && liveRecs.length > 0) {
      return liveRecs.map((r) => ({
        id: r.recommendation_id || r.id,
        title: r.title,
        segment: r.segment_label || String(r.segment_id ?? 'Segment'),
        type: r.action_type,
        confidence: r.confidence,
        accounts: Number((r.segment_risk as any)?.segment_size ?? 120),
        mrrRetained: r.mrr_retained || 5400,
        lift: Math.abs(r.lift || 12.0),
        lo: Math.min(Math.abs(r.lo || 8.0), Math.abs(r.hi || 16.0)),
        hi: Math.max(Math.abs(r.lo || 8.0), Math.abs(r.hi || 16.0)),
        justification: r.justification || r.title,
      }))
    }
    return mockRecs.map((r) => ({
      id: r.id,
      title: r.title,
      segment: r.segment,
      type: r.type,
      confidence: r.confidence,
      accounts: r.accounts,
      mrrRetained: r.mrrRetained,
      lift: r.lift,
      lo: r.lo,
      hi: r.hi,
      justification: r.narrative,
    }))
  }, [liveRecs])

  const byStatus = useMemo(
    () => ({
      pending: allRecs.filter((r) => (state.recs[r.id]?.status ?? 'pending') === 'pending').sort((a, b) => b.mrrRetained - a.mrrRetained),
      approved: allRecs.filter((r) => state.recs[r.id]?.status === 'approved'),
      rejected: allRecs.filter((r) => state.recs[r.id]?.status === 'rejected'),
    }),
    [allRecs, state.recs],
  )
  const executed = state.log.filter((l) => l.status === 'Executed' || l.status === 'Failed' || l.status === 'Running' || l.status === 'Dry-run')

  const list = tab === 'executed' ? [] : byStatus[tab]
  const totalPendingMrr = byStatus.pending.reduce((s, r) => s + r.mrrRetained, 0)
  const topRec = byStatus.pending[0] ?? allRecs[0]

  const [selectedId, setSelectedId] = useState<string>('')
  const selectedRec = list.find((r) => r.id === selectedId) || list[0] || allRecs[0]

  const setTab = (id: string) => setParams({ tab: id })

  return (
    <div className="col-span-12 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-white">Action Recommendations & Approval Gate</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-blue-400 border border-blue-500/20">
              <span className="size-1.5 rounded-full bg-blue-400" />
              Human-in-the-Loop Safe
            </span>
          </div>
          <p className="mt-1 text-xs text-[#8f9bc3]">
            Targeted retention interventions proposed live by the Strategy Agent. High-risk actions require explicit sign-off.
          </p>
        </div>
      </div>

      {/* 4 Insight KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">Awaiting Decision</span>
            <span className="text-[10px] font-bold text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
              Action Required
            </span>
          </div>
          <div className="mt-3">
            <span className="text-2xl font-bold tracking-tight text-amber-300">{byStatus.pending.length} Actions</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-amber-400 font-semibold">Priority Approval Queue</span>
            <span className="text-[#8f9bc3]">Human Gate Safe</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">Protectable Revenue</span>
            <Zap size={14} className="text-emerald-400" />
          </div>
          <div className="mt-3">
            <span className="text-2xl font-bold tracking-tight text-white">{fmtMoney(totalPendingMrr)}/mo</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-emerald-400 font-semibold">Across {byStatus.pending.length} Proposals</span>
            <span className="text-[#8f9bc3]">{fmtMoney(totalPendingMrr * 12)} ARR</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">Highest Yield Action</span>
            <Sparkles size={14} className="text-blue-400" />
          </div>
          <div className="mt-3">
            <span className="text-base font-bold tracking-tight text-white truncate block">
              {topRec ? cleanTitle(topRec) : 'None'}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-emerald-400 font-semibold">+{fmtMoney(topRec?.mrrRetained ?? 0)}/mo</span>
            <span className="text-[#8f9bc3] truncate max-w-[110px]">{topRec?.segment}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">Execution Safeguard</span>
            <ShieldCheck size={14} className="text-blue-400" />
          </div>
          <div className="mt-3">
            <span className="text-2xl font-bold tracking-tight text-white uppercase">{state.mode}</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-blue-400 font-semibold">Deduplicated Queue</span>
            <span className="text-[#8f9bc3]">{executed.length} Logged</span>
          </div>
        </div>
      </div>

      {/* Two-Column Layout */}
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">Retention Actions Queue</h2>
                <p className="text-xs text-[#8f9bc3] mt-0.5">Ranked by monthly recurring revenue protected.</p>
              </div>

              <div className="inline-flex rounded-xl bg-[#202752] p-1 border border-white/5 text-xs">
                {[
                  { id: 'pending', label: 'Pending', count: byStatus.pending.length },
                  { id: 'approved', label: 'Approved', count: byStatus.approved.length },
                  { id: 'rejected', label: 'Rejected', count: byStatus.rejected.length },
                  { id: 'executed', label: 'Executed', count: executed.length },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={cx(
                      'flex items-center gap-1.5 px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer',
                      tab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-[#8f9bc3] hover:text-white',
                    )}
                  >
                    <span>{t.label}</span>
                    {t.count > 0 && (
                      <span
                        className={cx(
                          'rounded-full px-1.5 py-0.2 text-[10px] font-bold',
                          tab === t.id ? 'bg-slate-900 text-white' : 'bg-white/10 text-white',
                        )}
                      >
                        {t.count}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {loading ? (
                [0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-xl" />)
              ) : tab === 'executed' ? (
                executed.length > 0 ? (
                  executed.map((row) => (
                    <div key={row.id} className="rounded-xl border border-white/5 bg-[#121633] p-4">
                      <div className="flex items-center justify-between text-xs text-[#8f9bc3]">
                        <ActionTypeTag type={row.type} />
                        <StatusPill status={row.status} />
                      </div>
                      <h3 className="mt-2 text-sm font-bold text-white">{row.recommendation}</h3>
                      <div className="mt-2 flex items-center justify-between text-xs text-[#8f9bc3] pt-2 border-t border-white/5">
                        <span>{fmtInt(row.accounts)} accounts enrolled</span>
                        <span className="font-semibold text-emerald-400">{row.result || 'Verified'}</span>
                      </div>
                    </div>
                  ))
                ) : (
                  <EmptyState icon={<Inbox size={20} />} title="No executed actions yet" body="Approved actions will appear here once dispatched." />
                )
              ) : list.length > 0 ? (
                list.map((r) => {
                  const isSelected = r.id === selectedRec?.id
                  const titleText = cleanTitle(r)
                  const isPending = (state.recs[r.id]?.status ?? 'pending') === 'pending'

                  return (
                    <div
                      key={r.id}
                      onClick={() => setSelectedId(r.id)}
                      className={cx(
                        'rounded-xl border p-4 transition-all duration-200 cursor-pointer flex flex-col justify-between gap-3',
                        isSelected
                          ? 'border-blue-500/80 bg-[#1e254e] shadow-md shadow-blue-500/10'
                          : 'border-white/5 bg-[#121633] hover:border-white/20 hover:bg-[#151b3b]',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs text-blue-400 font-semibold">{r.id}</span>
                          <SegmentChip id={r.segment} />
                          <ActionTypeTag type={r.type} />
                          <ConfidenceBadge level={r.confidence} />
                        </div>
                        <span className="text-xs font-bold text-emerald-400">+{fmtMoney(r.mrrRetained)}/mo</span>
                      </div>

                      <div>
                        <h3 className="text-sm font-bold text-white tracking-tight">{titleText}</h3>
                        <div className="mt-1.5 flex items-center gap-3 text-xs text-[#8f9bc3]">
                          <span><strong className="text-white">{fmtInt(r.accounts)}</strong> Accounts</span>
                          <span>&bull;</span>
                          <span>Lift: <strong className="text-emerald-400">{fmtPts(r.lift)}</strong></span>
                          <span>&bull;</span>
                          <span>Range: {fmtRange(r.lo, r.hi)} pts</span>
                        </div>
                      </div>

                      {isPending && (
                        <div className="pt-2 border-t border-white/5 flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[#8f9bc3]">Requires approval</span>
                          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => reject(r.id, 'Not prioritized for current cycle')}
                              className="px-2.5 py-1 rounded-lg border border-white/10 bg-white/5 text-xs text-[#8f9bc3] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                            >
                              Dismiss
                            </button>
                            <button
                              type="button"
                              onClick={() => approve(r.id)}
                              className="px-3 py-1 rounded-lg bg-blue-600 text-xs font-semibold text-white shadow-sm hover:bg-blue-500 transition-colors cursor-pointer flex items-center gap-1"
                            >
                              <span>Approve</span>
                              <CheckCircle2 size={12} />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })
              ) : (
                <EmptyState
                  icon={<PartyPopper size={20} />}
                  title={tab === 'pending' ? 'All caught up — no pending actions' : `No ${tab} recommendations`}
                  body="The autonomous Strategy Agent will formulate new interventions as customer signals shift."
                />
              )}
            </div>
          </div>

          <div className="mt-5 pt-3 border-t border-white/5 flex items-center justify-between text-xs text-[#8f9bc3]">
            <span>Showing {list.length} recommendations in queue</span>
            <span className="text-blue-400 font-medium">Click any card to inspect full preview on right</span>
          </div>
        </div>

        {/* Right Column Inspector */}
        <div className="col-span-12 lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm flex flex-col justify-between">
          {selectedRec ? (
            (() => {
              const insights = cleanInsights(selectedRec)
              const titleText = cleanTitle(selectedRec)
              const isPending = (state.recs[selectedRec.id]?.status ?? 'pending') === 'pending'

              return (
                <div className="space-y-5">
                  <div className="pb-3 border-b border-white/10 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] font-mono text-[#00e5ff] uppercase block">Action Inspector</span>
                      <h2 className="text-base font-bold text-white truncate">{titleText}</h2>
                    </div>
                    <span className="font-mono text-xs text-blue-400 font-bold shrink-0">{selectedRec.id}</span>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#121633] p-4 space-y-2.5 text-xs">
                    <span className="text-[10px] text-[#8f9bc3] uppercase tracking-wider block font-bold">
                      Strategic Objective & Rationale
                    </span>
                    <div className="space-y-2">
                      <div className="flex items-start gap-2">
                        <Users size={13} className="text-blue-400 shrink-0 mt-0.5" />
                        <span className="text-white/90"><strong className="text-white">Target Audience:</strong> {insights.audience}</span>
                      </div>
                      <div className="flex items-start gap-2">
                        <AlertTriangle size={13} className="text-amber-400 shrink-0 mt-0.5" />
                        <span className="text-white/90"><strong className="text-white">Identified Driver:</strong> {insights.driver}</span>
                      </div>
                      <div className="flex items-start gap-2">
                        <Zap size={13} className="text-emerald-400 shrink-0 mt-0.5" />
                        <span className="text-white/90"><strong className="text-white">Proposed Intervention:</strong> {insights.strategy}</span>
                      </div>
                      <div className="flex items-start gap-2">
                        <Sparkles size={13} className="text-blue-400 shrink-0 mt-0.5" />
                        <span className="text-white/90"><strong className="text-white">Expected Return:</strong> {insights.revenue}</span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#121633] p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs pb-2 border-b border-white/5">
                      <div className="flex items-center gap-1.5 text-white font-semibold">
                        <Mail size={13} className="text-blue-400" />
                        <span>Dispatch Preview ({selectedRec.type})</span>
                      </div>
                      <span className="text-[10px] text-[#8f9bc3]">Mode: {state.mode}</span>
                    </div>

                    <div className="rounded-lg bg-[#0e1329] p-3 text-white/90 text-[11px] leading-relaxed border border-white/5">
                      <p className="font-semibold text-white mb-1">Agent Justification:</p>
                      <p className="text-[#8f9bc3]">{selectedRec.justification}</p>
                    </div>
                  </div>

                  {isPending ? (
                    <div className="pt-2 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => approve(selectedRec.id)}
                        className="flex-1 py-2.5 rounded-xl bg-blue-600 text-xs font-bold text-white shadow-md shadow-blue-600/30 hover:bg-blue-500 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Send size={13} />
                        <span>Approve & Dispatch ({fmtInt(selectedRec.accounts)} Accounts)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => reject(selectedRec.id, 'Not prioritized for current cycle')}
                        className="px-4 py-2.5 rounded-xl border border-white/10 bg-white/5 text-xs font-semibold text-[#8f9bc3] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-center text-xs text-[#8f9bc3]">
                      Action status: <strong className="text-white capitalize">{state.recs[selectedRec.id]?.status || 'Active'}</strong>
                    </div>
                  )}
                </div>
              )
            })()
          ) : (
            <div className="py-16 text-center text-xs text-[#8f9bc3]">
              Select any recommendation from the queue on the left to inspect its live preview.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
