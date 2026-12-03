import { useState } from 'react'
import { useNavigate, Link } from 'react-router'
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Clock,
  Download,
  Flame,
  Loader2,
  ShieldAlert,
  Sparkles,
  Users,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { headline, recommendationById } from '@/data/mock'
import { fmtInt, fmtMoney } from '@/lib/format'
import { useApp } from '@/state/AppState'
import { useOverview } from '@/lib/hooks'
import type { LiveFeedEntry } from '@/lib/liveStream'
import { Button, cx } from '@/components/ui'

function MiniSparkline({ data, isGood = true }: { data: number[]; isGood?: boolean }) {
  const safeData = data.length >= 2 ? data : [1, 1]
  const min = Math.min(...safeData)
  const max = Math.max(...safeData)
  const range = max - min || 1
  const width = 110
  const height = 34

  const points = safeData
    .map((val, idx) => {
      const x = (idx / (safeData.length - 1)) * (width - 8) + 4
      const y = height - 4 - ((val - min) / range) * (height - 8)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <svg width={width} height={height} className="overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={isGood ? '#3b82f6' : '#f43f5e'}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  )
}

const SCENARIO_LABELS: Record<string, string> = {
  normal: 'Normal Business',
  churn_spike: 'Churn Spike',
  payment_failure: 'Payment Failure',
  feature_decline: 'Feature Decline',
  support_overload: 'Support Overload',
  customer_growth: 'Customer Growth',
  retention_success: 'Retention Success',
}

export default function Overview() {
  const { pendingIds, realtime, streamStatus } = useApp()
  const { data: liveOverview } = useOverview()
  const navigate = useNavigate()

  const biz = realtime?.kpis?.business
  const prod = realtime?.kpis?.product
  const exp = realtime?.kpis?.experiment

  // Consistent persisted KPIs from 1s stream with API/baseline fallbacks
  const totalMrr = biz?.mrr ?? liveOverview?.mrr ?? headline.mrr
  const arr = biz?.arr ?? Math.round(totalMrr * 12)
  const totalAccounts = biz?.total_customers ?? liveOverview?.accounts ?? headline.accounts
  const activeUsers = biz?.active_users ?? totalAccounts
  const newSignups = biz?.new_signups ?? 0
  const atRiskAccounts = biz?.at_risk_customers ?? liveOverview?.at_risk ?? headline.atRisk
  const mrrAtRisk = biz?.mrr_at_risk ?? liveOverview?.mrr_at_risk ?? headline.mrrAtRisk
  const churnRate = biz?.churn_rate ?? liveOverview?.churn_90 ?? headline.churn90
  const retentionRate = biz?.retention_rate ?? Number((100 - churnRate).toFixed(1))
  const paymentSuccessRate = biz?.payment_success_rate ?? 96.4
  const paymentFailures = biz?.payment_failure_count ?? 0

  const [timeRange, setTimeRange] = useState<'LIVE' | '30D' | '90D' | '1Y'>('LIVE')
  const [metricFilter, setMetricFilter] = useState<'mrr' | 'at_risk' | 'all'>('all')
  const [activityTab, setActivityTab] = useState<'all' | 'events' | 'payments' | 'agents'>('all')
  const [showAiRecommendations, setShowAiRecommendations] = useState(false)

  // Live 1s trend series from backend ring buffer
  const liveTrends = (realtime?.trends ?? []).map((t) => ({
    label: t.time,
    mrr: t.mrr,
    atRisk: t.at_risk_mrr,
    churn: t.churn_rate,
  }))

  const mrrSpark = liveTrends.length >= 2 ? liveTrends.map((d) => d.mrr) : [435, 442, 448, 452, Math.round(totalMrr / 1000)]
  const activeSpark = (realtime?.trends ?? []).length >= 2
    ? (realtime?.trends ?? []).map((t) => t.active_users)
    : [6820, 6910, 6980, 7020, activeUsers]
  const churnSpark = liveTrends.length >= 2 ? liveTrends.map((d) => d.churn) : [14.2, 13.5, 12.8, 12.1, churnRate]
  const atRiskSpark = liveTrends.length >= 2
    ? liveTrends.map((d) => d.atRisk)
    : [135, 131, 126, 123, Math.round(mrrAtRisk / 1000)]

  // Historical baseline curves scaled accurately to persisted totalMrr
  const baseScale = totalMrr / 456000
  const chartData1Y = [
    { label: 'Jan', mrr: Math.round(420 * baseScale), atRisk: Math.round(138 * baseScale) },
    { label: 'Mar', mrr: Math.round(431 * baseScale), atRisk: Math.round(132 * baseScale) },
    { label: 'May', mrr: Math.round(442 * baseScale), atRisk: Math.round(127 * baseScale) },
    { label: 'Jul', mrr: Math.round(450 * baseScale), atRisk: Math.round(122 * baseScale) },
    { label: 'Sep', mrr: Math.round(454 * baseScale), atRisk: Math.round(118 * baseScale) },
    { label: 'Live', mrr: Math.round(totalMrr / 1000), atRisk: Math.round(mrrAtRisk / 1000) },
  ]
  const chartData90D = [
    { label: 'W-10', mrr: Math.round(449 * baseScale), atRisk: Math.round(125 * baseScale) },
    { label: 'W-6', mrr: Math.round(452 * baseScale), atRisk: Math.round(122 * baseScale) },
    { label: 'W-2', mrr: Math.round(455 * baseScale), atRisk: Math.round(119 * baseScale) },
    { label: 'Live', mrr: Math.round(totalMrr / 1000), atRisk: Math.round(mrrAtRisk / 1000) },
  ]
  const chartData30D = [
    { label: 'D-20', mrr: Math.round(454 * baseScale), atRisk: Math.round(120 * baseScale) },
    { label: 'D-10', mrr: Math.round(455 * baseScale), atRisk: Math.round(118 * baseScale) },
    { label: 'Live', mrr: Math.round(totalMrr / 1000), atRisk: Math.round(mrrAtRisk / 1000) },
  ]

  const currentChartData =
    timeRange === 'LIVE'
      ? liveTrends.length >= 2
        ? liveTrends
        : chartData30D
      : timeRange === '1Y'
      ? chartData1Y
      : timeRange === '90D'
      ? chartData90D
      : chartData30D

  // Real live feed (Customer events + Agent executions)
  const feedItems: LiveFeedEntry[] = realtime?.feed ?? []
  const filteredFeed = feedItems.filter((item) => {
    if (activityTab === 'all') return true
    if (activityTab === 'agents') return item.kind === 'agent_execution'
    if (activityTab === 'payments') return item.event_type.includes('payment') || item.event_type.includes('subscription')
    if (activityTab === 'events') return item.kind === 'customer_event'
    return true
  })

  const agents = realtime?.agents ?? []
  const topRecommendations = pendingIds
    .map((id) => recommendationById[id])
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .slice(0, 3)

  const activeScenario = realtime?.simulation?.scenario ?? 'normal'
  const isSimRunning = Boolean(realtime?.simulation?.is_running ?? true)

  return (
    <div className="col-span-12 space-y-5">
      {/* ------------------------------------------------------------- */}
      {/* LIVE REAL-TIME TELEMETRY BAR (1-Second Clock & Status)        */}
      {/* ------------------------------------------------------------- */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <span
            className={cx(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold border',
              streamStatus === 'connected' && isSimRunning
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-300',
            )}
          >
            {streamStatus === 'connected' ? <Wifi size={12} /> : <WifiOff size={12} />}
            <span>
              {streamStatus === 'connected'
                ? isSimRunning
                  ? 'LIVE · 1s Stream'
                  : 'PAUSED'
                : streamStatus === 'reconnecting'
                ? 'RECONNECTING…'
                : 'CONNECTING…'}
            </span>
          </span>

          <span className="inline-flex items-center gap-1.5 text-xs font-mono text-white bg-[#121633] px-2.5 py-1 rounded-lg border border-white/10">
            <Clock size={12} className="text-blue-400" />
            <span>{realtime?.display_clock ?? '--:--:--'}</span>
          </span>

          <span className="inline-flex items-center gap-1.5 text-xs text-[#8f9bc3]">
            Scenario:
            <strong className="text-white font-semibold">
              {SCENARIO_LABELS[activeScenario] ?? activeScenario}
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-4 text-xs text-[#8f9bc3]">
          <span>
            Events Processed:{' '}
            <strong className="text-white font-mono">
              {fmtInt(realtime?.kpis?.total_events_emitted ?? liveOverview?.live_event_count ?? 0)}
            </strong>
          </span>
          <span>
            Causal Evidence:{' '}
            <strong className="text-blue-400 font-mono">
              {realtime?.causal_evidence_pending ?? 0}/{realtime?.causal_evidence_threshold ?? 12}
            </strong>
          </span>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* ROW 1: 4 Top KPI Cards (Real 1-Second Aggregated Business KPIs) */}
      {/* ------------------------------------------------------------- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: MRR & ARR */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm transition-all duration-200 hover:border-blue-500/30">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <div className="flex items-center gap-2">
              <span className="text-blue-400 font-bold text-sm">$</span>
              <span className="text-xs font-semibold text-white/90">Monthly Recurring Revenue</span>
            </div>
            <ArrowUpRight size={14} className="text-emerald-400" />
          </div>

          <div className="mt-3">
            <span className="text-2xl lg:text-[28px] font-bold tracking-tight text-white">
              {fmtMoney(totalMrr)}
            </span>
          </div>

          <div className="mt-3 flex items-end justify-between">
            <div className="text-xs">
              <span className="font-semibold text-emerald-400 block">ARR {fmtMoney(arr)}</span>
              <span className="text-[11px] text-[#8f9bc3]">{paymentSuccessRate}% billing success</span>
            </div>
            <MiniSparkline data={mrrSpark} isGood />
          </div>
        </div>

        {/* Card 2: Active Customers & Signups */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm transition-all duration-200 hover:border-blue-500/30">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <div className="flex items-center gap-2">
              <Users size={14} className="text-blue-400" />
              <span className="text-xs font-semibold text-white/90">Active Customers</span>
            </div>
            <ArrowUpRight size={14} className="text-emerald-400" />
          </div>

          <div className="mt-3">
            <span className="text-2xl lg:text-[28px] font-bold tracking-tight text-white">
              {fmtInt(biz?.active_customers ?? totalAccounts)}
            </span>
          </div>

          <div className="mt-3 flex items-end justify-between">
            <div className="text-xs">
              <span className="font-semibold text-emerald-400 block">+{fmtInt(newSignups)} new signups</span>
              <span className="text-[11px] text-[#8f9bc3]">{fmtInt(activeUsers)} active users</span>
            </div>
            <MiniSparkline data={activeSpark} isGood />
          </div>
        </div>

        {/* Card 3: Churn Rate & Retention Rate */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm transition-all duration-200 hover:border-blue-500/30">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <div className="flex items-center gap-2">
              <Activity size={14} className="text-blue-400" />
              <span className="text-xs font-semibold text-white/90">Churn & Retention Rate</span>
            </div>
            <ArrowDownRight size={14} className="text-emerald-400" />
          </div>

          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl lg:text-[28px] font-bold tracking-tight text-white">
              {churnRate.toFixed(1)}%
            </span>
            <span className="text-xs font-semibold text-emerald-400">({retentionRate.toFixed(1)}% retained)</span>
          </div>

          <div className="mt-3 flex items-end justify-between">
            <div className="text-xs">
              <span className="font-semibold text-white block">{fmtInt(biz?.cancelled_subscriptions ?? 0)} cancelled</span>
              <span className="text-[11px] text-[#8f9bc3]">{fmtInt(biz?.new_subscriptions ?? 0)} new subs</span>
            </div>
            <MiniSparkline data={churnSpark} isGood={false} />
          </div>
        </div>

        {/* Card 4: Revenue At Risk & Payment Alerts */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm transition-all duration-200 hover:border-blue-500/30">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <div className="flex items-center gap-2">
              <ShieldAlert size={14} className="text-rose-400" />
              <span className="text-xs font-semibold text-white/90">Revenue At Risk</span>
            </div>
            <ArrowDownRight size={14} className="text-rose-400" />
          </div>

          <div className="mt-3">
            <span className="text-2xl lg:text-[28px] font-bold tracking-tight text-white">
              {fmtMoney(mrrAtRisk)}
            </span>
          </div>

          <div className="mt-3 flex items-end justify-between">
            <div className="text-xs">
              <span className="font-semibold text-rose-400 block">{fmtInt(atRiskAccounts)} at-risk accounts</span>
              <span className="text-[11px] text-[#8f9bc3]">{fmtInt(paymentFailures)} payment failures</span>
            </div>
            <MiniSparkline data={atRiskSpark} isGood={false} />
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* LIVE 5-AGENT ORCHESTRATION STATUS STRIP                       */}
      {/* ------------------------------------------------------------- */}
      {agents.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {agents.map((ag) => {
            const isRunning = ag.status === 'running'
            const isDone = ag.status === 'completed'
            return (
              <div
                key={ag.name}
                className={cx(
                  'rounded-xl border p-3 transition-all',
                  isRunning
                    ? 'border-blue-500/60 bg-[#1e254e] shadow-sm shadow-blue-500/15'
                    : 'border-white/[0.08] bg-[#161c3d]',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Bot size={13} className={isRunning ? 'text-blue-400' : 'text-emerald-400'} />
                    <span className="text-xs font-bold text-white truncate">{ag.name}</span>
                  </div>
                  {isRunning ? (
                    <Loader2 size={12} className="animate-spin text-blue-400 shrink-0" />
                  ) : isDone ? (
                    <CheckCircle2 size={12} className="text-emerald-400 shrink-0" />
                  ) : (
                    <span className="size-2 rounded-full bg-slate-500 shrink-0" />
                  )}
                </div>
                <p className="mt-1.5 text-[11px] text-[#8f9bc3] truncate">{ag.detail}</p>
                <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-[#5e6b94]">
                  <span>{isRunning ? 'Processing…' : ag.status.toUpperCase()}</span>
                  <span>{ag.processed ? `${fmtInt(ag.processed)} recs` : ''} {ag.duration_s ? `· ${ag.duration_s}s` : ''}</span>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* ROW 2: Two-Column Layout (Live Trajectory & Mixed Event Feed) */}
      {/* ------------------------------------------------------------- */}
      <div className="grid grid-cols-12 gap-6">
        {/* Left Column (col-span-8): Live MRR/Risk Trajectory + Product & Experiment Summary */}
        <div className="col-span-12 lg:col-span-8 space-y-6">
          <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-white tracking-tight">Live Revenue & Risk Trajectory</h2>
                <p className="text-xs text-[#8f9bc3] mt-0.5">
                  Calculated directly from active recurring subscriptions and live churn scores
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex items-center rounded-xl bg-[#202752] p-1 border border-white/5 text-xs">
                  {(['LIVE', '30D', '90D', '1Y'] as const).map((range) => (
                    <button
                      key={range}
                      type="button"
                      onClick={() => setTimeRange(range)}
                      className={cx(
                        'px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer',
                        timeRange === range
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-[#8f9bc3] hover:text-white',
                      )}
                    >
                      {range === 'LIVE' ? '1s Live' : range}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const headers = 'Timestamp,Total_MRR_k,At_Risk_MRR_k\n'
                    const rows = currentChartData.map((d) => `${d.label},${d.mrr},${d.atRisk}`).join('\n')
                    const blob = new Blob([headers + rows], { type: 'text/csv' })
                    const url = URL.createObjectURL(blob)
                    const a = document.createElement('a')
                    a.href = url
                    a.download = `revenue_analytics_${timeRange}.csv`
                    a.click()
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#222a57] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2c366e] transition-colors cursor-pointer"
                >
                  <Download size={13} />
                  <span>Export</span>
                </button>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setMetricFilter(metricFilter === 'mrr' ? 'all' : 'mrr')}
                className={cx(
                  'rounded-lg px-3 py-1 text-xs font-semibold transition-all cursor-pointer',
                  metricFilter === 'mrr' || metricFilter === 'all'
                    ? 'bg-[#8b5cf6] text-white shadow-xs'
                    : 'border border-white/10 bg-[#202752] text-[#8f9bc3]',
                )}
              >
                Total MRR ($k)
              </button>
              <button
                type="button"
                onClick={() => setMetricFilter(metricFilter === 'at_risk' ? 'all' : 'at_risk')}
                className={cx(
                  'rounded-lg px-3 py-1 text-xs font-semibold transition-all cursor-pointer',
                  metricFilter === 'at_risk' || metricFilter === 'all'
                    ? 'bg-[#00e5ff] text-slate-950 shadow-xs'
                    : 'border border-white/10 bg-[#202752] text-[#8f9bc3]',
                )}
              >
                Revenue At Risk ($k)
              </button>
              <Link
                to="/churn-risk"
                className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 inline-flex items-center gap-1"
              >
                <span>Churn Risk Analysis</span>
                <ArrowRight size={11} />
              </Link>
            </div>

            <div className="mt-5 h-[265px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={currentChartData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis dataKey="label" stroke="#5e6b94" fontSize={11} tickLine={false} />
                  <YAxis stroke="#5e6b94" fontSize={11} tickLine={false} tickFormatter={(val) => `$${val}k`} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#121633',
                      borderColor: 'rgba(255,255,255,0.12)',
                      borderRadius: 12,
                      fontSize: 12,
                      color: '#ffffff',
                    }}
                    formatter={(val: any, name: any) => [
                      `$${Number(val).toLocaleString()}k`,
                      name === 'mrr' ? 'Total MRR' : 'Revenue At Risk',
                    ]}
                  />
                  {(metricFilter === 'mrr' || metricFilter === 'all') && (
                    <Line
                      type="monotone"
                      dataKey="mrr"
                      name="mrr"
                      stroke="#b388ff"
                      strokeWidth={2.5}
                      dot={false}
                      isAnimationActive={false}
                    />
                  )}
                  {(metricFilter === 'at_risk' || metricFilter === 'all') && (
                    <Line
                      type="monotone"
                      dataKey="atRisk"
                      name="atRisk"
                      stroke="#00e5ff"
                      strokeWidth={2.5}
                      dot={false}
                      isAnimationActive={false}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Product & Treatment/Control Metrics Bar */}
            <div className="mt-5 pt-4 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl bg-[#121633] p-3 border border-white/5">
                <span className="text-[10px] text-[#8f9bc3] uppercase block">Top Used Feature</span>
                <span className="font-bold text-white mt-0.5 block truncate">
                  {prod?.most_used_features?.[0]?.feature ?? 'TechSupport'}
                </span>
                <span className="text-[11px] text-emerald-400">
                  {prod?.most_used_features?.[0]?.adoption_pct ?? 42}% adoption
                </span>
              </div>

              <div className="rounded-xl bg-[#121633] p-3 border border-white/5">
                <span className="text-[10px] text-[#8f9bc3] uppercase block">Feature Usage / Sessions</span>
                <span className="font-bold text-white mt-0.5 block">
                  {fmtInt(prod?.total_feature_usage ?? 0)}
                </span>
                <span className="text-[11px] text-blue-400">
                  {fmtInt(prod?.product_session_count ?? 0)} sessions
                </span>
              </div>

              <div className="rounded-xl bg-[#121633] p-3 border border-white/5">
                <span className="text-[10px] text-[#8f9bc3] uppercase block">Feature Engagement</span>
                <span className="font-bold text-white mt-0.5 block">{prod?.feature_engagement ?? 74}%</span>
                <span className="text-[11px] text-[#8f9bc3]">
                  Low: {prod?.least_used_features?.[0]?.feature ?? 'StreamingTV'}
                </span>
              </div>

              <div className="rounded-xl bg-[#121633] p-3 border border-white/5">
                <span className="text-[10px] text-[#8f9bc3] uppercase block">Treatment vs Control</span>
                <span className="font-bold text-emerald-400 mt-0.5 block">
                  {exp && exp.treatment_count > 0
                    ? `${exp.measured_lift_pts >= 0 ? '+' : ''}${exp.measured_lift_pts} pts lift`
                    : 'Awaiting Cohort'}
                </span>
                <span className="text-[11px] text-[#8f9bc3]">
                  {exp ? `${exp.treatment_count}T / ${exp.control_count}C` : '0T / 0C'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column (col-span-4): Unified Real-Time Event & Agent Feed */}
        <div className="col-span-12 lg:col-span-4 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm flex flex-col">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-white tracking-tight">Live Activity Stream</h2>
              <p className="text-xs text-[#8f9bc3] mt-0.5">Real-time events & autonomous agents</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
              <span className="size-1.5 rounded-full bg-emerald-400 animate-ping" />
              1s Push
            </span>
          </div>

          <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
            {([
              ['all', 'All'],
              ['events', 'Customer'],
              ['payments', 'Billing'],
              ['agents', 'Agents'],
            ] as const).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActivityTab(tab)}
                className={cx(
                  'px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap',
                  activityTab === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-[#8f9bc3] hover:text-white',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="mt-4 space-y-2.5 flex-1 overflow-y-auto max-h-[395px] pr-1">
            {filteredFeed.length > 0 ? (
              filteredFeed.map((item) => {
                const timeStr = item.timestamp ? new Date(item.timestamp).toLocaleTimeString([], { hour12: false }) : '--:--:--'
                return (
                  <div
                    key={item.id}
                    className={cx(
                      'rounded-xl border p-3 transition-all',
                      item.kind === 'agent_execution'
                        ? 'border-blue-500/30 bg-[#1c2450]'
                        : 'border-white/5 bg-[#1b2248]/80 hover:border-blue-500/30',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[10px] text-[#5e6b94]">{timeStr}</span>
                          <span
                            className={cx(
                              'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider border',
                              item.tone === 'agent'
                                ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                                : item.tone === 'good'
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                : item.tone === 'bad'
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                                : item.tone === 'warn'
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                : 'bg-white/10 text-blue-300 border-white/10',
                            )}
                          >
                            {item.badge}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-white mt-1 truncate">{item.title}</p>
                        <p className="text-[11px] text-[#8f9bc3] truncate mt-0.5">{item.detail}</p>
                      </div>

                      {item.amount && (
                        <span
                          className={cx(
                            'text-[11px] font-bold shrink-0',
                            item.tone === 'bad'
                              ? 'text-rose-400'
                              : item.tone === 'warn'
                              ? 'text-amber-300'
                              : 'text-emerald-400',
                          )}
                        >
                          {item.amount}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })
            ) : (
              <div className="py-12 text-center text-xs text-[#8f9bc3]">
                Waiting for live simulation stream…
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* ROW 3: Autonomous BI Intelligence & Retention Decision Bar    */}
      {/* ------------------------------------------------------------- */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-500/10 px-2.5 py-0.5 text-xs font-semibold text-blue-400 border border-blue-500/20">
              <Sparkles size={12} />
              <span>Strategy & Action Agent Fleet</span>
              <span className="size-1 rounded-full bg-blue-400" />
              <span className="text-emerald-400 font-medium">Live Loop Active</span>
            </div>
            <h3 className="text-base font-bold text-white">Autonomous Retention Intelligence</h3>
            <p className="text-xs text-[#8f9bc3]">
              Real-time monitoring across {fmtInt(totalAccounts)} accounts.
              {pendingIds.length > 0 ? (
                <> <strong className="text-amber-400 font-semibold">{pendingIds.length} retention proposals</strong> awaiting human-in-the-loop review.</>
              ) : (
                <> All priority retention actions have been evaluated.</>
              )}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowAiRecommendations(!showAiRecommendations)}
              icon={<Sparkles size={13} className="text-blue-400" />}
            >
              {showAiRecommendations ? 'Hide Quick View' : `Quick View (${pendingIds.length})`}
            </Button>
            <Button
              variant="decision"
              size="sm"
              onClick={() => navigate('/recommendations')}
              icon={<Zap size={13} />}
            >
              Review Recommendations
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/churn-risk')}
              icon={<ShieldAlert size={13} className="text-rose-400" />}
            >
              Analyze Churn
            </Button>
          </div>
        </div>

        {showAiRecommendations && topRecommendations.length > 0 && (
          <div className="mt-5 pt-5 border-t border-white/10 space-y-3">
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">Priority AI Recommendations</h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {topRecommendations.map((rec) => (
                <div key={rec.id} className="rounded-xl border border-white/10 bg-[#121633] p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white truncate">{rec.title}</span>
                    <span className="text-[10px] font-bold text-emerald-400">{fmtMoney(rec.mrrRetained)}/mo</span>
                  </div>
                  <p className="text-[11px] text-[#8f9bc3] line-clamp-2">{rec.narrative}</p>
                  <div className="pt-2 flex items-center justify-between text-[11px]">
                    <span className="text-[#5e6b94]">{rec.confidence} confidence</span>
                    <Link to="/recommendations" className="text-blue-400 hover:underline font-semibold">
                      Review &rarr;
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
