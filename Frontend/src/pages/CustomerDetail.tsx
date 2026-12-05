import { Link, useParams } from 'react-router'
import {
  ArrowLeft,
  CreditCard,
  LifeBuoy,
  MousePointerClick,
  SearchX,
  Smile,
  TriangleAlert,
} from 'lucide-react'
import {
  accountById,
  accountSurvival,
  levelFor,
  recommendationById,
  segmentById,
  type TimelineEvent,
} from '@/data/mock'
import { DEMO_CUSTOMERS_BY_DAY } from '@/data/demoFullData'
import { FALLBACK_AT_RISK_CUSTOMERS } from '@/pages/AtRisk'
import { fmtMoney } from '@/lib/format'
import { useCustomerDetail } from '@/lib/hooks'
import { useApp } from '@/state/AppState'
import { useDemoState } from '@/state/DemoState'
import { AccountSurvival } from '@/components/charts'
import {
  EmptyState,
  RiskBadge,
  SegmentChip,
  Skeleton,
  StatusPill,
  cx,
} from '@/components/ui'

const kindIcon: Record<TimelineEvent['kind'], typeof CreditCard> = {
  usage: MousePointerClick,
  payment: CreditCard,
  support: LifeBuoy,
  csat: Smile,
}
const kindLabel: Record<TimelineEvent['kind'], string> = {
  usage: 'Product Usage',
  payment: 'Billing & Payment',
  support: 'Support Case',
  csat: 'Customer CSAT',
}

export default function CustomerDetail() {
  const { id } = useParams()
  const { state } = useApp()
  const { currentDay } = useDemoState()
  const mockAcc = id ? accountById[id] : undefined
  const demoCust = id
    ? (DEMO_CUSTOMERS_BY_DAY[currentDay] ?? Object.values(DEMO_CUSTOMERS_BY_DAY).flat()).find((c) => c.id === id)
    : undefined
  const fallbackCust = id ? FALLBACK_AT_RISK_CUSTOMERS.find((c) => c.id === id) : undefined
  const isLocalCustomer = Boolean(mockAcc || demoCust || fallbackCust)
  const { data: liveDetail, loading } = useCustomerDetail(isLocalCustomer ? '' : (id ?? ''))

  if (!isLocalCustomer && loading) {
    return (
      <div className="col-span-12 space-y-6">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    )
  }

  if (!liveDetail && !isLocalCustomer) {
    return (
      <div className="col-span-12 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-8 text-center">
        <EmptyState
          icon={<SearchX size={20} aria-hidden />}
          title={`Account ${id ?? ''} not found`}
          body="This customer may not exist in the active cohort."
          action={
            <Link to="/at-risk" className="text-xs font-semibold text-blue-400 hover:underline">
              &larr; Back to At-Risk Customers
            </Link>
          }
        />
      </div>
    )
  }

  const localSummary = demoCust ?? fallbackCust
  const cid = liveDetail?.customer_id ?? mockAcc?.id ?? localSummary!.id
  const cname = liveDetail?.name ?? mockAcc?.name ?? localSummary!.name
  const segLabel = liveDetail?.segment_label ?? (mockAcc ? segmentById[mockAcc.segment].name : localSummary!.segment)
  const plan = liveDetail?.plan ?? mockAcc?.plan ?? 'Standard'
  const tenureMonths = liveDetail?.tenure_months ?? mockAcc?.tenureMonths ?? localSummary!.tenure
  const mrr = liveDetail?.mrr ?? mockAcc?.mrr ?? localSummary!.mrr
  const riskPct = liveDetail
    ? (liveDetail.risk_score <= 1 ? Math.round(liveDetail.risk_score * 100) : Math.round(liveDetail.risk_score))
    : (mockAcc?.risk ?? localSummary!.riskScore)
  const days = liveDetail?.days ?? mockAcc?.days ?? localSummary?.daysUntilChurn ?? 30
  const daysLo = liveDetail?.days_lo ?? mockAcc?.daysLo ?? Math.max(5, Math.round(days * 0.6))
  const daysHi = liveDetail?.days_hi ?? mockAcc?.daysHi ?? Math.round(days * 1.5)
  const reason = liveDetail?.reason ?? mockAcc?.reason ?? localSummary!.primaryReason
  const drivers = liveDetail?.drivers?.length
    ? liveDetail.drivers
    : (mockAcc?.drivers ?? [localSummary!.primaryReason, `Recommended action: ${localSummary!.recommendation}`])
  const level = levelFor(riskPct)

  const timeline: TimelineEvent[] = (liveDetail?.timeline as any) ?? mockAcc?.timeline ?? [
    { date: localSummary?.lastContact ?? 'Recent', kind: 'usage', text: localSummary?.primaryReason ?? 'Risk alert triggered', tone: 'bad' },
  ]
  const survivalData = liveDetail?.survival_curve?.length
    ? liveDetail.survival_curve.map((pt) => ({ ...pt, segment: pt.account }))
    : mockAcc
    ? accountSurvival(mockAcc)
    : Array.from({ length: 13 }, (_, i) => {
        const day = i * 10
        const lam = Math.log(2) / Math.max(1, days)
        return {
          day,
          account: Math.round(Math.exp(-lam * day) * 1000) / 10,
          segment: Math.max(40, 100 - i * 2.5),
        }
      })

  const recs = liveDetail?.recommendations ?? (mockAcc
    ? mockAcc.recs.map((rid) => ({
        recommendation_id: rid,
        action_type: recommendationById[rid]?.type ?? 'Targeted email',
        justification: recommendationById[rid]?.title ?? rid,
        status: state.recs[rid]?.status ?? 'pending',
      }))
    : [{
        recommendation_id: `REC-${cid}`,
        action_type: 'Retention Action',
        justification: localSummary!.recommendation,
        status: 'pending',
      }])

  return (
    <div className="col-span-12 space-y-6">
      <div className="pb-1">
        <Link
          to="/churn-risk"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8f9bc3] hover:text-white transition-colors mb-3"
        >
          <ArrowLeft size={13} />
          <span>Back to Churn Risk Roster</span>
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-[#00e5ff]">{cid}</span>
              <h1 className="text-2xl font-bold tracking-tight text-white">{cname}</h1>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[#8f9bc3]">
              <SegmentChip id={segLabel} />
              <span>{plan} Plan</span>
              <span className="text-[#5e6b94]">&bull;</span>
              <span>{tenureMonths} Months Tenure</span>
              <span className="text-[#5e6b94]">&bull;</span>
              <span className="font-bold text-white">{fmtMoney(mrr)} MRR</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm space-y-5">
          <div className="pb-3 border-b border-white/10">
            <h2 className="text-base font-bold text-white tracking-tight">Predicted Churn Exposure</h2>
            <p className="text-xs text-[#8f9bc3] mt-0.5">Live Cox PH + GBM cancellation estimate</p>
          </div>

          <div className="flex items-end gap-6">
            <div>
              <span className={cx('text-3xl font-bold block', level === 'High' ? 'text-rose-400' : 'text-amber-400')}>
                {riskPct}%
              </span>
              <RiskBadge level={level} className="mt-1" />
            </div>
            <div>
              <span className="text-2xl font-bold text-white block">~{days} days</span>
              <span className="text-xs text-[#8f9bc3]">likely within {daysLo}–{daysHi} days</span>
            </div>
          </div>

          <div className="pt-3 border-t border-white/5">
            <span className="text-xs font-bold text-white block mb-2">Primary Churn Driver: {reason}</span>
            <ul className="space-y-2">
              {drivers.map((d) => (
                <li key={d} className="flex items-start gap-2.5 text-xs text-[#8f9bc3] rounded-lg bg-[#121633] p-2.5 border border-white/5">
                  <TriangleAlert size={14} className="shrink-0 text-amber-400 mt-0.5" />
                  <span className="text-white/90">{d}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="col-span-12 lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm">
          <div className="pb-3 border-b border-white/10">
            <h2 className="text-base font-bold text-white tracking-tight">Account Retention Trajectory</h2>
            <p className="text-xs text-[#8f9bc3] mt-0.5">Survival projection across the next 120 days</p>
          </div>

          <div className="mt-4">
            <AccountSurvival data={survivalData} color="#3b82f6" segmentName={segLabel} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm">
          <div className="pb-3 border-b border-white/10">
            <h2 className="text-base font-bold text-white tracking-tight">Customer Live Event Timeline</h2>
            <p className="text-xs text-[#8f9bc3] mt-0.5">Persisted usage sessions, billing events, and support cases</p>
          </div>

          <ol className="mt-4 space-y-4">
            {timeline.length > 0 ? (
              timeline.map((e, i) => {
                const Icon = kindIcon[e.kind] ?? MousePointerClick
                return (
                  <li key={i} className="flex items-start gap-3 text-xs">
                    <span
                      className={cx(
                        'size-8 rounded-xl shrink-0 flex items-center justify-center border',
                        e.tone === 'bad'
                          ? 'border-rose-500/30 bg-rose-500/10 text-rose-400'
                          : e.tone === 'good'
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                          : 'border-white/10 bg-[#121633] text-blue-400',
                      )}
                    >
                      <Icon size={14} />
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-white">{e.text}</p>
                      <p className="text-[11px] text-[#8f9bc3] mt-0.5">
                        {kindLabel[e.kind] ?? 'Event'} &bull; {e.date}
                      </p>
                    </div>
                  </li>
                )
              })
            ) : (
              <li className="text-xs text-[#8f9bc3]">No live simulated events recorded for this account yet.</li>
            )}
          </ol>
        </div>

        <div className="col-span-12 lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm">
          <h3 className="text-sm font-bold text-white pb-3 border-b border-white/10">
            Formulated Retention Interventions
          </h3>
          <ul className="mt-3 space-y-2">
            {recs.map((r) => (
              <li key={r.recommendation_id}>
                <Link
                  to="/recommendations"
                  className="block rounded-xl border border-white/10 bg-[#121633] p-3 hover:border-blue-500/40 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] text-[#00e5ff]">{r.recommendation_id}</span>
                    <StatusPill status={r.status === 'approved' ? 'Approved' : r.status === 'rejected' ? 'Rejected' : 'Pending'} />
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-white line-clamp-2">{r.justification}</p>
                </Link>
              </li>
            ))}
            {recs.length === 0 && (
              <li className="text-xs text-[#8f9bc3]">No active recommendations targeting this customer.</li>
            )}
          </ul>
        </div>
      </div>
    </div>
  )
}
