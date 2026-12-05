import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  Flag,
  Layers,
  MapPin,
  Sparkles,
  Table,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react'
import {
  recommendations as mockRecs,
  segments as mockSegments,
  type SegmentId,
} from '@/data/mock'
import { api, type Recommendation as ApiRec, type Segment as ApiSegment } from '@/lib/api'
import { fmtInt, fmtMoney, fmtPts } from '@/lib/format'
import { useApp } from '@/state/AppState'
import DataTable from '@/components/DataTable'
import { BubbleClusterMap, DivergingBars, EngagementTrend, Sparkline } from '@/components/charts'
import {
  Button,
  RiskBadge,
  Skeleton,
  cx,
} from '@/components/ui'

export default function Segments() {
  const { state, realtime } = useApp()
  const navigate = useNavigate()
  const [liveSegments, setLiveSegments] = useState<ApiSegment[] | null>(null)
  const [liveRecs, setLiveRecs] = useState<ApiRec[]>([])
  const [selectedId, setSelectedId] = useState<string>('')
  const [viewMode, setViewMode] = useState<'map' | 'table'>('map')
  const [loading, setLoading] = useState(true)
  const lastBehaviorRunRef = useRef<string | null>(null)

  const loadSegments = async () => {
    try {
      const [segs, recs] = await Promise.all([api.segments(), api.recommendations()])
      setLiveSegments(segs)
      setLiveRecs(recs)
    } catch {
      /* fallback to mock if offline */
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadSegments()
  }, [])

  useEffect(() => {
    const beh = realtime?.agents?.find((a) => a.name === 'User Behavior Agent')
    if (beh?.last_run && beh.last_run !== lastBehaviorRunRef.current) {
      lastBehaviorRunRef.current = beh.last_run
      loadSegments()
    }
  }, [realtime])

  const allSegments = useMemo(() => {
    if (liveSegments && liveSegments.length > 0) {
      return liveSegments.map((s) => ({
        id: s.id as SegmentId,
        name: s.name,
        color: s.color,
        accounts: s.accounts,
        avgMrr: s.avg_mrr,
        avgRisk: s.avg_risk,
        riskLevel: s.risk_level,
        atRisk: s.at_risk,
        mrrAtRisk: s.mrr_at_risk,
        riskTrend: s.risk_trend,
        riskSeries: s.risk_series ?? [s.avg_risk, s.avg_risk],
        flags: s.flags,
        summary: s.summary,
        position: s.position,
        profile: s.profile,
        engagement: s.engagement ?? [],
      }))
    }
    return mockSegments
  }, [liveSegments])

  const rows = state.segmentFilter === 'all'
    ? allSegments
    : allSegments.filter((s) => s.id === state.segmentFilter || s.name === state.segmentFilter)

  const sel = allSegments.find((s) => s.id === selectedId) || allSegments[0]

  const largestCohort = useMemo(() => [...allSegments].sort((a, b) => b.accounts - a.accounts)[0], [allSegments])
  const highestRiskCohort = useMemo(() => [...allSegments].sort((a, b) => b.avgRisk - a.avgRisk)[0], [allSegments])
  const maxExposureCohort = useMemo(() => [...allSegments].sort((a, b) => b.mrrAtRisk - a.mrrAtRisk)[0], [allSegments])
  const mostLoyalCohort = useMemo(() => [...allSegments].sort((a, b) => a.avgRisk - b.avgRisk)[0], [allSegments])

  const segmentRecs = useMemo(() => {
    if (liveRecs.length > 0) {
      return liveRecs.filter((r) => r.segment_label === sel.name || `seg-${r.segment_id}` === sel.id)
    }
    return mockRecs
      .filter((r) => r.segment === sel.id)
      .map((r) => ({
        recommendation_id: r.id,
        title: r.title,
        justification: r.narrative,
        mrr_retained: r.mrrRetained,
      }))
  }, [liveRecs, sel])

  return (
    <div className="col-span-12 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-white">Customer Behavioral Segments</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-blue-400 border border-blue-500/20">
              <span className="size-1.5 rounded-full bg-blue-400 animate-pulse" />
              DBSCAN + Autoencoder Live
            </span>
          </div>
          <p className="mt-1 text-xs text-[#8f9bc3]">
            Unsupervised clustering continuously segments accounts by usage intensity, tenure, and risk velocity.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => navigate('/feature-impact')}
          icon={<Sparkles size={13} className="text-blue-400" />}
        >
          Explore Causal Drivers
        </Button>
      </div>

      {/* 4 Insight KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">Largest Cohort</span>
            <Users size={14} className="text-blue-400" />
          </div>
          <div className="mt-3">
            <span className="text-base font-bold tracking-tight text-white block truncate">{largestCohort?.name}</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-400">{fmtInt(largestCohort?.accounts ?? 0)} Accounts</span>
            <span className="text-[#8f9bc3]">{allSegments.length} Clusters</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">Highest Risk Tier</span>
            <span className="text-[10px] font-bold text-rose-400 bg-rose-500/10 px-1.5 py-0.5 rounded border border-rose-500/20">
              High Churn
            </span>
          </div>
          <div className="mt-3">
            <span className="text-base font-bold tracking-tight text-rose-400 block truncate">{highestRiskCohort?.name}</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-rose-400">{highestRiskCohort?.avgRisk}% Mean Risk</span>
            <span className="text-[#8f9bc3]">{fmtInt(highestRiskCohort?.atRisk ?? 0)} at risk</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">Max MRR Exposure</span>
            <Layers size={14} className="text-blue-400" />
          </div>
          <div className="mt-3">
            <span className="text-base font-bold tracking-tight text-white block truncate">{maxExposureCohort?.name}</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-rose-400">{fmtMoney(maxExposureCohort?.mrrAtRisk ?? 0)}/mo At Risk</span>
            <span className="text-[#8f9bc3]">Avg {fmtMoney(maxExposureCohort?.avgMrr ?? 0)}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <span className="text-xs font-semibold text-white/90">Most Loyal Cohort</span>
            <TrendingUp size={14} className="text-emerald-400" />
          </div>
          <div className="mt-3">
            <span className="text-base font-bold tracking-tight text-emerald-400 block truncate">{mostLoyalCohort?.name}</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-400">{mostLoyalCohort?.avgRisk}% Mean Risk</span>
            <span className="text-[#8f9bc3]">High Stability</span>
          </div>
        </div>
      </div>

      {/* Two-Column Split Layout */}
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">Behavioral Cohorts</h2>
                <p className="text-xs text-[#8f9bc3] mt-0.5">Click any cohort below to inspect its live profile.</p>
              </div>

              <div className="inline-flex rounded-xl bg-[#202752] p-1 border border-white/5 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('map')}
                  className={cx(
                    'flex items-center gap-1.5 px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer',
                    viewMode === 'map' ? 'bg-white text-slate-900 shadow-xs' : 'text-[#8f9bc3] hover:text-white',
                  )}
                >
                  <MapPin size={12} />
                  <span>Cluster Map</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={cx(
                    'flex items-center gap-1.5 px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer',
                    viewMode === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-[#8f9bc3] hover:text-white',
                  )}
                >
                  <Table size={12} />
                  <span>Cohort Table</span>
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {allSegments.map((s) => {
                const isSelected = sel.id === s.id
                return (
                  <div
                    key={s.id}
                    onClick={() => setSelectedId(s.id)}
                    className={cx(
                      'rounded-xl border p-3 transition-all duration-200 cursor-pointer shadow-sm',
                      isSelected
                        ? 'border-blue-500/80 bg-[#1e254e] shadow-md shadow-blue-500/10'
                        : 'border-white/5 bg-[#121633] hover:border-white/20 hover:bg-[#151b3b]',
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="size-2 rounded-full" style={{ background: s.color }} />
                      <RiskBadge level={s.riskLevel} />
                    </div>
                    <h3 className="mt-2 text-xs font-bold text-white truncate">{s.name}</h3>
                    <p className="mt-0.5 text-xs font-semibold text-white/90">{fmtInt(s.accounts)}</p>
                    <div className="mt-1 pt-1 border-t border-white/5 text-[10px] text-rose-400">
                      {fmtInt(s.atRisk)} at-risk
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="mt-5">
              {viewMode === 'map' ? (
                <div>
                  <div className="flex items-center justify-between text-xs text-[#8f9bc3] mb-2">
                    <span>Tenure Depth (X) vs Service Adoption (Y)</span>
                    <span className="text-[11px] text-blue-400">Bubble size = Account Volume</span>
                  </div>
                  {loading ? (
                    <Skeleton className="h-[280px] rounded-xl" />
                  ) : (
                    <BubbleClusterMap data={allSegments as any} selected={sel.id} onSelect={(id) => setSelectedId(id)} />
                  )}
                </div>
              ) : (
                <DataTable
                  caption="Segments"
                  loading={loading}
                  rows={rows}
                  rowKey={(r) => r.id}
                  onRowClick={(r) => setSelectedId(r.id)}
                  rowLabel={(r) => `Select ${r.name}`}
                  defaultSort={{ key: 'accounts', dir: 'desc' }}
                  columns={[
                    {
                      key: 'name',
                      header: 'Segment',
                      sortValue: (r) => r.name,
                      render: (r) => (
                        <span className="flex items-center gap-2 font-bold text-white text-xs">
                          <span className="size-2 rounded-full shrink-0" style={{ background: r.color }} />
                          <span className="truncate max-w-[160px]">{r.name}</span>
                        </span>
                      ),
                    },
                    { key: 'accounts', header: 'Accounts', align: 'right', sortValue: (r) => r.accounts, render: (r) => <span className="font-semibold text-white text-xs">{fmtInt(r.accounts)}</span> },
                    { key: 'mrr', header: 'Avg MRR', align: 'right', sortValue: (r) => r.avgMrr, render: (r) => <span className="font-semibold text-white text-xs">{fmtMoney(r.avgMrr)}</span> },
                    { key: 'atrisk', header: 'At-Risk', align: 'right', sortValue: (r) => r.atRisk, render: (r) => <span className="font-semibold text-rose-400 text-xs">{fmtInt(r.atRisk)}</span> },
                    {
                      key: 'risk',
                      header: 'Mean Risk',
                      sortValue: (r) => r.avgRisk,
                      render: (r) => (
                        <span className="flex items-center gap-1.5">
                          <RiskBadge level={r.riskLevel} />
                          <span className="text-[11px] text-[#8f9bc3]">{r.avgRisk}%</span>
                        </span>
                      ),
                    },
                    {
                      key: 'trend',
                      header: 'Trajectory',
                      sortValue: (r) => r.riskTrend,
                      render: (r) => (
                        <div className="flex items-center gap-2">
                          <Sparkline data={r.riskSeries} color="#3b82f6" width={60} height={18} label={`${r.name} trend`} />
                          <span className="text-[11px] font-semibold text-[#8f9bc3]">
                            {r.riskTrend === 0 ? 'live' : fmtPts(r.riskTrend)}
                          </span>
                        </div>
                      ),
                    },
                  ]}
                />
              )}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between text-xs text-[#8f9bc3]">
            <span>Showing {allSegments.length} live behavioral cohorts</span>
            <span className="text-blue-400 font-medium">Click any cohort to inspect detailed diagnostic on right</span>
          </div>
        </div>

        {/* Right Column Inspector */}
        <div className="col-span-12 lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm flex flex-col justify-between">
          <div className="space-y-4">
            <div className="pb-3 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="size-3 rounded-full shrink-0" style={{ background: sel.color }} />
                <div className="min-w-0">
                  <span className="text-[10px] font-mono text-[#00e5ff] uppercase block">Cohort Diagnostic</span>
                  <h2 className="text-base font-bold text-white truncate">{sel.name}</h2>
                </div>
              </div>
              <RiskBadge level={sel.riskLevel} />
            </div>

            <p className="text-xs text-[#8f9bc3] leading-relaxed">{sel.summary}</p>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-[#121633] p-2.5 border border-white/5">
                <span className="text-[10px] text-[#8f9bc3] uppercase block">Accounts</span>
                <span className="text-sm font-bold text-white mt-0.5 block">{fmtInt(sel.accounts)}</span>
              </div>
              <div className="rounded-xl bg-[#121633] p-2.5 border border-white/5">
                <span className="text-[10px] text-[#8f9bc3] uppercase block">At Risk</span>
                <span className="text-sm font-bold text-rose-400 mt-0.5 block">{fmtInt(sel.atRisk)}</span>
              </div>
              <div className="rounded-xl bg-[#121633] p-2.5 border border-white/5">
                <span className="text-[10px] text-[#8f9bc3] uppercase block">MRR Exposure</span>
                <span className="text-sm font-bold text-rose-400 mt-0.5 block">{fmtMoney(sel.mrrAtRisk)}</span>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#121633] p-3.5 space-y-2">
              <span className="text-[10px] text-[#8f9bc3] uppercase tracking-wider block font-bold">
                Key Behavioral Flags
              </span>
              <div className="flex flex-wrap gap-1.5">
                {sel.flags.map((f) => (
                  <span
                    key={f}
                    className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300"
                  >
                    <Flag size={10} />
                    {f}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#121633] p-3.5">
              <span className="text-[10px] text-[#8f9bc3] uppercase tracking-wider block font-bold mb-2">
                Feature & Usage Lift vs Fleet Average
              </span>
              {loading ? <Skeleton className="h-32 rounded-xl" /> : <DivergingBars data={sel.profile} color={sel.color} />}
            </div>

            {segmentRecs.length > 0 && (
              <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 text-blue-300 font-semibold">
                    <Zap size={13} />
                    <span>Targeted Strategy Proposal</span>
                  </div>
                  <span className="font-bold text-emerald-400">
                    +{fmtMoney(segmentRecs[0].mrr_retained)}/mo
                  </span>
                </div>
                <p className="text-xs text-white/90 font-medium line-clamp-2">{segmentRecs[0].title}</p>
                <p className="text-[11px] text-[#8f9bc3] line-clamp-2">{segmentRecs[0].justification}</p>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-white/10 flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/churn-risk')}
              className="px-3.5 py-2 rounded-xl border border-white/10 bg-white/5 text-xs font-semibold text-[#8f9bc3] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              View Accounts
            </button>
            <button
              type="button"
              onClick={() => navigate('/recommendations')}
              className="flex-1 py-2 rounded-xl bg-blue-600 text-xs font-bold text-white shadow-md shadow-blue-600/30 hover:bg-blue-500 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles size={13} />
              <span>Review Retention Interventions</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Engagement Chart */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm">
        <div className="pb-4 border-b border-white/10">
          <h2 className="text-base font-bold text-white tracking-tight">Cohort Session Velocity Comparison</h2>
          <p className="text-xs text-[#8f9bc3] mt-0.5">
            Relative active session engagement across behavioral cohorts.
          </p>
        </div>
        <div className="mt-5">
          {loading ? (
            <Skeleton className="h-[280px] rounded-xl" />
          ) : allSegments.some((s) => s.engagement.length > 0) ? (
            <EngagementTrend data={allSegments as any} />
          ) : (
            <div className="rounded-xl border border-white/10 bg-[#121633] p-8 text-center text-xs text-[#8f9bc3]">
              Multi-week session velocity is not present in this point-in-time dataset snapshot. Segment profiles above reflect real cross-sectional cluster metrics.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
