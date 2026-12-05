import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  PieChart,
  Search,
  SearchX,
  ShieldAlert,
  Sparkles,
  User,
  Users,
} from 'lucide-react'
import {
  accounts as mockAccounts,
  churnReasons as mockChurnReasons,
  expectedCancellations as mockExpected,
  headline,
  levelFor,
  survival as mockSurvival,
} from '@/data/mock'
import { api, type ChurnRiskData, type Customer } from '@/lib/api'
import { fmtInt, fmtMoney } from '@/lib/format'
import { useApp } from '@/state/AppState'
import { SurvivalCurve } from '@/components/charts'
import {
  Button,
  EmptyState,
  RiskBadge,
  SegmentChip,
  Select,
  Skeleton,
  cx,
} from '@/components/ui'

interface DisplayAccount {
  id: string
  name: string
  segmentLabel: string
  plan: string
  tenureMonths: number
  mrr: number
  risk: number
  days: number
  daysLo: number
  daysHi: number
  reason: string
  drivers: string[]
}

export default function ChurnRisk() {
  const { state, realtime, setSegment } = useApp()
  const navigate = useNavigate()
  const [reason, setReason] = useState<'all' | 'Dissatisfaction' | 'Payment'>('all')
  const [level, setLevel] = useState<'all' | 'High' | 'Medium'>('all')
  const [search, setSearch] = useState('')
  const [viewTab, setViewTab] = useState<'queue' | 'survival'>('queue')

  const [churnData, setChurnData] = useState<ChurnRiskData | null>(null)
  const [liveCustomers, setLiveCustomers] = useState<DisplayAccount[] | null>(null)
  const [loading, setLoading] = useState(true)
  const lastChurnRunRef = useRef<string | null>(null)

  const loadChurnData = async () => {
    try {
      const [cr, custPage] = await Promise.all([
        api.churnRisk(),
        api.customers({ page: 1, page_size: 40, sort_by: 'risk_score', sort_dir: 'desc' }),
      ])
      setChurnData(cr)
      const mapped: DisplayAccount[] = custPage.customers.map((c: Customer) => ({
        id: c.customer_id,
        name: c.name || `Customer ${c.customer_id}`,
        segmentLabel: c.segment_label || 'Segment',
        plan: c.plan || 'Month-to-month',
        tenureMonths: c.tenure_months,
        mrr: c.mrr,
        risk: c.risk_score <= 1 ? Math.round(c.risk_score * 100) : Math.round(c.risk_score),
        days: c.days ?? 45,
        daysLo: c.days_lo ?? 24,
        daysHi: c.days_hi ?? 75,
        reason: c.reason ? c.reason.charAt(0).toUpperCase() + c.reason.slice(1) : 'Dissatisfaction',
        drivers: c.drivers?.length ? c.drivers : ['Engagement & billing telemetry signals'],
      }))
      setLiveCustomers(mapped)
    } catch {
      /* fallback to mock if backend offline */
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadChurnData()
  }, [])

  // Automatically refresh whenever Churn Prediction Agent completes a run
  useEffect(() => {
    const churnAgent = realtime?.agents?.find((a) => a.name === 'Churn Prediction Agent')
    if (churnAgent?.last_run && churnAgent.last_run !== lastChurnRunRef.current) {
      lastChurnRunRef.current = churnAgent.last_run
      loadChurnData()
    }
  }, [realtime])

  const allAccounts: DisplayAccount[] = useMemo(() => {
    if (liveCustomers && liveCustomers.length > 0) return liveCustomers
    return mockAccounts.map((a) => ({
      id: a.id,
      name: a.name,
      segmentLabel: a.segment,
      plan: a.plan,
      tenureMonths: a.tenureMonths,
      mrr: a.mrr,
      risk: a.risk,
      days: a.days,
      daysLo: a.daysLo,
      daysHi: a.daysHi,
      reason: a.reason,
      drivers: a.drivers,
    }))
  }, [liveCustomers])

  const segmentOptions = useMemo(() => {
    const uniq = Array.from(new Set(allAccounts.map((a) => a.segmentLabel)))
    return [{ value: 'all', label: 'All Segments' }, ...uniq.map((s) => ({ value: s, label: s }))]
  }, [allAccounts])

  const rows = useMemo(() => {
    return allAccounts.filter((a) => {
      const matchSeg = state.segmentFilter === 'all' || a.segmentLabel === state.segmentFilter
      const matchReason = reason === 'all' || a.reason.toLowerCase().includes(reason.toLowerCase())
      const matchLevel = level === 'all' || levelFor(a.risk) === level
      const matchSearch =
        !search.trim() ||
        a.name.toLowerCase().includes(search.toLowerCase()) ||
        a.id.toLowerCase().includes(search.toLowerCase())
      return matchSeg && matchReason && matchLevel && matchSearch
    })
  }, [allAccounts, state.segmentFilter, reason, level, search])

  const [selectedId, setSelectedId] = useState<string>('')
  const selectedAccount = rows.find((a) => a.id === selectedId) || rows[0] || allAccounts[0]
  const selLevel = levelFor(selectedAccount?.risk ?? 50)

  const biz = realtime?.kpis?.business
  const totalAccounts = biz?.total_customers ?? churnData?.accounts ?? headline.accounts
  const atRiskCount = biz?.at_risk_customers ?? churnData?.at_risk ?? headline.atRisk
  const mrrAtRisk = biz?.mrr_at_risk ?? churnData?.mrr_at_risk ?? headline.mrrAtRisk
  const mrrAtRiskShare = biz?.mrr_at_risk_share ?? churnData?.mrr_at_risk_share ?? headline.mrrAtRiskShare
  const cancellations = churnData?.expected_cancellations ?? mockExpected
  const reasons = churnData?.churn_reasons?.length
    ? churnData.churn_reasons.map((r) => ({ label: r.reason, share: r.share, detail: r.detail }))
    : mockChurnReasons.map((r) => ({ label: r.reason, share: r.share, detail: r.detail }))
  const survivalCurve = churnData?.survival?.length ? churnData.survival : mockSurvival

  const filtered = reason !== 'all' || level !== 'all' || state.segmentFilter !== 'all' || Boolean(search)

  return (
    <div className="col-span-12 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-white">Churn Risk Modeling</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-blue-400 border border-blue-500/20">
              <span className="size-1.5 rounded-full bg-blue-400 animate-pulse" />
              Cox PH + GBM Live Model
            </span>
          </div>
          <p className="mt-1 text-xs text-[#8f9bc3]">
            Identifies which accounts are likely to cancel, estimated time window, and primary driving signals.
          </p>
        </div>

        <Button
          variant="decision"
          size="sm"
          onClick={() => navigate('/recommendations')}
          icon={<Sparkles size={13} />}
        >
          Formulate Retention Strategy
        </Button>
      </div>

      {/* 4 Insight KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">At-Risk Accounts</span>
            <Users size={14} className="text-blue-400" />
          </div>
          <div className="mt-3">
            <span className="text-2xl font-bold tracking-tight text-white">{fmtInt(atRiskCount)}</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-rose-400 font-semibold">{((atRiskCount / Math.max(1, totalAccounts)) * 100).toFixed(1)}% of fleet</span>
            <span className="text-[#8f9bc3]">From {fmtInt(totalAccounts)} total</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">Critical (30-Day Window)</span>
            <Clock size={14} className="text-rose-400" />
          </div>
          <div className="mt-3">
            <span className="text-2xl font-bold tracking-tight text-rose-400">
              {fmtInt(cancellations[0]?.accounts ?? 84)} Accounts
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-rose-400 font-semibold">30-Day Cox PH Projection</span>
            <span className="text-[#8f9bc3]">From survival model</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">MRR At Risk</span>
            <ShieldAlert size={14} className="text-rose-400" />
          </div>
          <div className="mt-3">
            <span className="text-2xl font-bold tracking-tight text-rose-400">{fmtMoney(mrrAtRisk)}</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-rose-400 font-semibold">{mrrAtRiskShare}% of monthly revenue</span>
            <span className="text-[#8f9bc3]">Protectable</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">Primary Root Signal</span>
            <PieChart size={14} className="text-blue-400" />
          </div>
          <div className="mt-3">
            <span className="text-xl font-bold tracking-tight text-white truncate block">
              {reasons[0]?.label || 'Mixed'}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-blue-400 font-semibold">{reasons[0]?.share ?? 60}% of risk volume</span>
            <span className="text-[#8f9bc3]">Live Model</span>
          </div>
        </div>
      </div>

      {/* Two-Column Split Layout */}
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">At-Risk Accounts Queue</h2>
                <p className="text-xs text-[#8f9bc3] mt-0.5">
                  Prioritized by live cancellation probability and monthly revenue exposure.
                </p>
              </div>

              <div className="inline-flex rounded-xl bg-[#202752] p-1 border border-white/5 text-xs">
                <button
                  type="button"
                  onClick={() => setViewTab('queue')}
                  className={cx(
                    'px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer',
                    viewTab === 'queue' ? 'bg-white text-slate-900 shadow-xs' : 'text-[#8f9bc3] hover:text-white',
                  )}
                >
                  Accounts ({rows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewTab('survival')}
                  className={cx(
                    'px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer',
                    viewTab === 'survival' ? 'bg-white text-slate-900 shadow-xs' : 'text-[#8f9bc3] hover:text-white',
                  )}
                >
                  Fleet Survival Curve
                </button>
              </div>
            </div>

            {viewTab === 'queue' ? (
              <>
                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8f9bc3]" />
                    <input
                      type="text"
                      placeholder="Search account ID..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="w-full h-8 pl-8 pr-3 text-xs rounded-lg border border-white/10 bg-[#121633] text-white placeholder:text-[#5e6b94] focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <Select
                    label="Segment"
                    value={state.segmentFilter}
                    onChange={(v) => setSegment(v as typeof state.segmentFilter)}
                    options={segmentOptions}
                  />

                  <div className="inline-flex rounded-lg bg-[#202752] p-0.5 border border-white/5 text-xs">
                    {(['all', 'High', 'Medium'] as const).map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() => setLevel(l)}
                        className={cx(
                          'px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer',
                          level === l ? 'bg-blue-600 text-white shadow-xs' : 'text-[#8f9bc3] hover:text-white',
                        )}
                      >
                        {l === 'all' ? 'All' : l}
                      </button>
                    ))}
                  </div>

                  {filtered && (
                    <button
                      type="button"
                      onClick={() => {
                        setReason('all')
                        setLevel('all')
                        setSegment('all')
                        setSearch('')
                      }}
                      className="text-xs font-semibold text-blue-400 hover:underline px-1 cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </div>

                <div className="mt-4 space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
                  {loading ? (
                    [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)
                  ) : rows.length > 0 ? (
                    rows.map((r) => {
                      const isSelected = r.id === selectedAccount?.id
                      const rLevel = levelFor(r.risk)

                      return (
                        <div
                          key={r.id}
                          onClick={() => setSelectedId(r.id)}
                          className={cx(
                            'rounded-xl border p-3.5 transition-all duration-150 cursor-pointer flex items-center justify-between gap-3',
                            isSelected
                              ? 'border-blue-500/80 bg-[#1e254e] shadow-md shadow-blue-500/10'
                              : 'border-white/5 bg-[#121633] hover:border-white/20 hover:bg-[#151b3b]',
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="size-9 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
                              <User size={15} className="text-blue-400" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-sm text-white truncate">{r.name}</span>
                                <span className="font-mono text-[11px] text-[#8f9bc3]">{r.id}</span>
                              </div>
                              <div className="mt-1 flex items-center gap-2 text-xs text-[#8f9bc3]">
                                <SegmentChip id={r.segmentLabel} />
                                <span>&bull;</span>
                                <span>{r.plan}</span>
                                <span>&bull;</span>
                                <span className="text-white font-semibold">{fmtMoney(r.mrr)}/mo</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-4 shrink-0">
                            <div className="text-right">
                              <span className="block text-xs font-semibold text-white">~{r.days} days</span>
                              <span className="text-[10px] text-[#8f9bc3]">{r.reason}</span>
                            </div>
                            <RiskBadge level={rLevel} value={r.risk} />
                          </div>
                        </div>
                      )
                    })
                  ) : (
                    <EmptyState
                      icon={<SearchX size={18} aria-hidden />}
                      title="No accounts match these filters"
                      body="Try adjusting your risk tier or segment filter."
                    />
                  )}
                </div>
              </>
            ) : (
              <div className="mt-5 space-y-4">
                <div className="flex items-center justify-between text-xs text-[#8f9bc3]">
                  <span>Kaplan-Meier / Cox PH Survival Projection</span>
                  <span className="text-blue-400 font-semibold">180-Day Window</span>
                </div>
                <div className="pt-2">
                  <SurvivalCurve data={survivalCurve} />
                </div>
                <div className="grid grid-cols-3 gap-3 pt-3 border-t border-white/5 text-xs">
                  {cancellations.map((e) => (
                    <div key={e.window} className="rounded-xl bg-[#121633] p-3 border border-white/5">
                      <span className="text-[#8f9bc3] text-[11px] block">{e.window}</span>
                      <span className="text-base font-bold text-white mt-1 block">{fmtInt(e.accounts)} Accounts</span>
                      <span className="text-rose-400 text-[10px]">
                        {((e.accounts / Math.max(1, totalAccounts)) * 100).toFixed(1)}% fleet risk
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between text-xs text-[#8f9bc3]">
            <span>Showing top {rows.length} of {fmtInt(atRiskCount)} at-risk accounts</span>
            <span className="text-blue-400 font-medium">Click any row to inspect customer profile</span>
          </div>
        </div>

        {/* Right Column Inspector */}
        {selectedAccount && (
          <div className="col-span-12 lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm flex flex-col justify-between">
            <div>
              <div className="pb-3 border-b border-white/10 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-mono text-[#00e5ff] uppercase block">Customer Inspector</span>
                  <h2 className="text-base font-bold text-white">{selectedAccount.name}</h2>
                </div>
                <span className="font-mono text-xs text-blue-400 font-bold">{selectedAccount.id}</span>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl bg-[#121633] p-3 border border-white/5">
                  <span className="text-[10px] text-[#8f9bc3] uppercase block">Monthly MRR</span>
                  <span className="text-base font-bold text-white mt-0.5 block">{fmtMoney(selectedAccount.mrr)}</span>
                </div>
                <div className="rounded-xl bg-[#121633] p-3 border border-white/5">
                  <span className="text-[10px] text-[#8f9bc3] uppercase block">Contract Plan</span>
                  <span className="text-xs font-bold text-white mt-1 block truncate">{selectedAccount.plan}</span>
                </div>
                <div className="rounded-xl bg-[#121633] p-3 border border-white/5">
                  <span className="text-[10px] text-[#8f9bc3] uppercase block">Expected Window</span>
                  <span className="text-sm font-bold text-rose-400 mt-0.5 block">~{selectedAccount.days}d</span>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-rose-400 font-semibold text-xs">
                    <ShieldAlert size={14} />
                    <span>Cancellation Probability</span>
                  </div>
                  <RiskBadge level={selLevel} value={selectedAccount.risk} />
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-3xl font-extrabold text-white">{selectedAccount.risk}%</span>
                  <span className="text-xs text-rose-300">
                    Window: {selectedAccount.daysLo}–{selectedAccount.daysHi} days
                  </span>
                </div>
                <div className="w-full bg-white/10 rounded-full h-1.5 overflow-hidden">
                  <div className="bg-rose-500 h-full rounded-full" style={{ width: `${selectedAccount.risk}%` }} />
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-white/10 bg-[#121633] p-4 space-y-2.5">
                <span className="text-[10px] text-[#8f9bc3] uppercase tracking-wider block font-bold">
                  Identified Causal Drivers & Signals
                </span>
                <div className="space-y-2 text-xs">
                  <div className="flex items-start gap-2 text-white/90">
                    <AlertTriangle size={13} className="text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-white">Primary Driver:</strong> {selectedAccount.reason}
                    </span>
                  </div>
                  {selectedAccount.drivers.map((drv, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-white/80">
                      <span className="size-1.5 rounded-full bg-blue-400 shrink-0 mt-1.5" />
                      <span>{drv}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-white/10 bg-[#121633] p-4">
                <div className="flex items-center justify-between text-xs pb-2 border-b border-white/5">
                  <span className="text-[10px] text-[#8f9bc3] uppercase font-bold">Fleet Churn Distribution</span>
                  <span className="text-[11px] text-blue-400 font-semibold">Live Signals</span>
                </div>
                <div className="mt-3 space-y-2 text-xs">
                  {reasons.slice(0, 3).map((r, i) => (
                    <div key={r.label} className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-white">
                        <span className={cx('size-2 rounded-full', i === 0 ? 'bg-blue-500' : i === 1 ? 'bg-rose-500' : 'bg-amber-400')} />
                        {r.label}
                      </span>
                      <strong className="text-white">{r.share}%</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-white/10 flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate(`/customers/${selectedAccount.id}`)}
                className="px-4 py-2.5 rounded-xl border border-white/10 bg-white/5 text-xs font-semibold text-[#8f9bc3] hover:text-white hover:bg-white/10 transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Eye size={13} />
                <span>Full History</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/recommendations')}
                className="flex-1 py-2.5 rounded-xl bg-blue-600 text-xs font-bold text-white shadow-md shadow-blue-600/30 hover:bg-blue-500 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles size={13} />
                <span>Formulate Retention Outreach</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Model Validation Card */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <CheckCircle2 size={16} className="text-emerald-400" />
          <h3 className="text-sm font-bold text-white">Model Validation & Calibration Benchmarks</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-[#8f9bc3]">
          <div className="rounded-xl bg-[#121633] p-3.5 border border-white/5">
            <p className="font-semibold text-white">Continuous Cox PH Scoring</p>
            <p className="mt-1">Predictions automatically incorporate incoming payment failures, support tickets, and session drops without future label leakage.</p>
          </div>
          <div className="rounded-xl bg-[#121633] p-3.5 border border-white/5">
            <p className="font-semibold text-white">30-Day Early Warning</p>
            <p className="mt-1">Customers transitioning from Active to Declining are surfaced in the queue before billing failure escalates to cancellation.</p>
          </div>
          <div className="rounded-xl bg-[#121633] p-3.5 border border-white/5">
            <p className="font-semibold text-white">Survival Confidence Interval</p>
            <p className="mt-1">Window estimates represent median expected survival time bounded by the model&apos;s hazard curve.</p>
          </div>
        </div>
      </div>
    </div>
  )
}
