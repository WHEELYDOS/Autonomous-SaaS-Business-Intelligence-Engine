import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  DollarSign,
  Sparkles,
  Zap,
} from 'lucide-react'
import { features as mockFeatures, recommendations as mockRecs } from '@/data/mock'
import { api, type Feature as ApiFeature, type Recommendation as ApiRec } from '@/lib/api'
import { fmtInt, fmtPts, fmtRange } from '@/lib/format'
import { useApp } from '@/state/AppState'
import { ForestPlot, NaiveVsCausalBars } from '@/components/charts'
import { SegmentChip, Skeleton, cx } from '@/components/ui'

export default function FeatureImpact() {
  const { realtime } = useApp()
  const [params, setParams] = useSearchParams()
  const [liveFeatures, setLiveFeatures] = useState<ApiFeature[] | null>(null)
  const [liveRecs, setLiveRecs] = useState<ApiRec[]>([])
  const [loading, setLoading] = useState(true)
  const lastFeatureRunRef = useRef<string | null>(null)

  const [viewMode, setViewMode] = useState<'cards' | 'forest'>('cards')
  const [filterType, setFilterType] = useState<'all' | 'proven' | 'confounded'>('all')

  const loadFeatures = async () => {
    try {
      const [feats, recs] = await Promise.all([api.features(), api.recommendations()])
      setLiveFeatures(feats)
      setLiveRecs(recs)
    } catch {
      /* fallback to mock */
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadFeatures()
  }, [])

  // Only refresh when Feature Analysis Agent actually finds sufficient evidence & updates
  useEffect(() => {
    const featAgent = realtime?.agents?.find((a) => a.name === 'Feature Analysis Agent')
    if (featAgent?.last_run && featAgent.last_run !== lastFeatureRunRef.current) {
      lastFeatureRunRef.current = featAgent.last_run
      loadFeatures()
    }
  }, [realtime])

  const allFeatures = useMemo(() => {
    if (liveFeatures && liveFeatures.length > 0) {
      return liveFeatures.map((x) => ({
        id: x.id,
        name: x.name,
        lift: x.lift,
        lo: Math.min(x.lo, x.hi),
        hi: Math.max(x.lo, x.hi),
        naive: x.naive,
        significant: x.significant,
        sampleSize: x.sample_size,
        adoption: x.adoption ?? 'Dataset telemetry',
        responding: x.responding ?? [],
        explanation: x.explanation,
      }))
    }
    return mockFeatures
  }, [liveFeatures])

  const selectedId = params.get('feature') ?? allFeatures[0]?.id ?? 'scheduled-reports'
  const f = allFeatures.find((x) => x.id === selectedId) ?? allFeatures[0]
  const promote = allFeatures.filter((x) => x.significant)
  const positiveDrivers = promote.filter((x) => x.lift > 0)
  const skip = allFeatures.filter((x) => !x.significant)

  const displayedFeatures = allFeatures.filter((item) => {
    if (filterType === 'proven') return item.significant
    if (filterType === 'confounded') return !item.significant
    return true
  })

  const topDriver = [...positiveDrivers].sort((a, b) => b.lift - a.lift)[0] ?? promote[0] ?? allFeatures[0]
  const biggestTrap = useMemo(() => {
    return [...allFeatures].sort((a, b) => Math.abs(b.naive - b.lift) - Math.abs(a.naive - a.lift))[0] ?? allFeatures[0]
  }, [allFeatures])

  const linkedRecs = liveRecs.length > 0 ? liveRecs : mockRecs

  return (
    <div className="col-span-12 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold tracking-tight text-white">Causal Feature Impact Analysis</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-blue-400 border border-blue-500/20">
              <span className="size-1.5 rounded-full bg-blue-400" />
              DoubleML LinearDML
            </span>
            <span className="text-[11px] font-mono text-[#8f9bc3] bg-[#161c3d] px-2.5 py-0.5 rounded-full border border-white/10">
              Evidence Buffer: {realtime?.causal_evidence_pending ?? 0}/{realtime?.causal_evidence_threshold ?? 12} obs
            </span>
          </div>
          <p className="mt-1 text-xs text-[#8f9bc3]">
            Isolates true causal retention drivers when sufficient new observations accumulate — never guessing from correlation alone.
          </p>
        </div>

        <Link
          to="/recommendations"
          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/30 bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-md shadow-blue-600/30 hover:bg-blue-500 transition-colors"
        >
          <Zap size={13} />
          <span>Review Linked Actions</span>
        </Link>
      </div>

      {/* 4 Insight KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <div className="flex items-center gap-2">
              <Sparkles size={14} className="text-emerald-400" />
              <span className="text-xs font-semibold text-white/90">#1 Retention Driver</span>
            </div>
            <ArrowUpRight size={14} className="text-emerald-400" />
          </div>
          <div className="mt-3">
            <span className="text-lg font-bold tracking-tight text-white truncate block">
              {topDriver?.name}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-400">{fmtPts(topDriver?.lift ?? 0)} Causal Lift</span>
            <span className="text-[#8f9bc3]">{fmtInt(topDriver?.sampleSize ?? 7043)} samples</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <div className="flex items-center gap-2">
              <AlertTriangle size={14} className="text-amber-400" />
              <span className="text-xs font-semibold text-white/90">Correlation Trap</span>
            </div>
            <span className="text-[10px] font-bold text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
              Confounded
            </span>
          </div>
          <div className="mt-3">
            <span className="text-lg font-bold tracking-tight text-white truncate block">
              {biggestTrap?.name}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-rose-400 font-semibold">
              {Math.abs((biggestTrap?.naive ?? 0) - (biggestTrap?.lift ?? 0)).toFixed(1)} pt Bias Gap
            </span>
            <span className="text-[#8f9bc3]">Naive vs DML</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <div className="flex items-center gap-2">
              <DollarSign size={14} className="text-blue-400" />
              <span className="text-xs font-semibold text-white/90">Verified Drivers</span>
            </div>
            <ArrowUpRight size={14} className="text-emerald-400" />
          </div>
          <div className="mt-3">
            <span className="text-xl font-bold tracking-tight text-white">{promote.length} Proven Levers</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-emerald-400 font-semibold">p &lt; 0.05 Significant</span>
            <span className="text-[#8f9bc3]">Safe to promote</span>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm">
          <div className="flex items-center justify-between text-[#8f9bc3]">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={14} className="text-blue-400" />
              <span className="text-xs font-semibold text-white/90">Causal Precision</span>
            </div>
            <span className="text-[10px] font-mono text-[#00e5ff]">DoubleML</span>
          </div>
          <div className="mt-3">
            <span className="text-xl font-bold tracking-tight text-white">
              {promote.length} of {allFeatures.length} Actionable
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-blue-400 font-semibold">{Math.round((promote.length / Math.max(1, allFeatures.length)) * 100)}% Signal</span>
            <span className="text-[#8f9bc3]">{skip.length} Non-significant</span>
          </div>
        </div>
      </div>

      {/* Two-Column Split Layout */}
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-8 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">Feature Retention Impact Ranking</h2>
                <p className="text-xs text-[#8f9bc3] mt-0.5">
                  Evaluates true retention lift after controlling for confounders.
                </p>
              </div>

              <div className="inline-flex rounded-xl bg-[#202752] p-1 border border-white/5 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={cx(
                    'px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer',
                    viewMode === 'cards' ? 'bg-white text-slate-900 shadow-xs' : 'text-[#8f9bc3] hover:text-white',
                  )}
                >
                  Executive Cards
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('forest')}
                  className={cx(
                    'px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer',
                    viewMode === 'forest' ? 'bg-white text-slate-900 shadow-xs' : 'text-[#8f9bc3] hover:text-white',
                  )}
                >
                  Statistical Forest Plot
                </button>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterType('all')}
                className={cx(
                  'rounded-lg px-3 py-1 text-xs font-semibold transition-all cursor-pointer',
                  filterType === 'all' ? 'bg-blue-600 text-white shadow-xs' : 'border border-white/10 bg-[#202752] text-[#8f9bc3] hover:text-white',
                )}
              >
                All Features ({allFeatures.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterType('proven')}
                className={cx(
                  'rounded-lg px-3 py-1 text-xs font-semibold transition-all cursor-pointer',
                  filterType === 'proven' ? 'bg-emerald-600 text-white shadow-xs' : 'border border-white/10 bg-[#202752] text-emerald-400 hover:text-white',
                )}
              >
                Proven Causal Drivers ({promote.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterType('confounded')}
                className={cx(
                  'rounded-lg px-3 py-1 text-xs font-semibold transition-all cursor-pointer',
                  filterType === 'confounded' ? 'bg-amber-600 text-white shadow-xs' : 'border border-white/10 bg-[#202752] text-amber-400 hover:text-white',
                )}
              >
                Non-Significant / Confounded ({skip.length})
              </button>
            </div>

            {viewMode === 'cards' ? (
              <div className="mt-5 space-y-3 max-h-[520px] overflow-y-auto pr-1">
                {loading ? (
                  [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)
                ) : (
                  displayedFeatures.map((item, idx) => {
                    const isSelected = item.id === f?.id
                    const isPositiveDriver = item.significant && item.lift > 0
                    const isNegativeRisk = item.significant && item.lift < 0
                    return (
                      <div
                        key={item.id}
                        onClick={() => setParams({ feature: item.id }, { replace: true })}
                        className={cx(
                          'rounded-xl border p-4 transition-all duration-200 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4',
                          isSelected
                            ? 'border-blue-500/80 bg-[#1e254e] shadow-md shadow-blue-500/10'
                            : 'border-white/5 bg-[#121633] hover:border-white/20 hover:bg-[#151b3b]',
                        )}
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div
                            className={cx(
                              'size-9 rounded-xl flex items-center justify-center shrink-0 font-bold text-xs border',
                              isPositiveDriver
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                                : isNegativeRisk
                                ? 'border-rose-500/30 bg-rose-500/10 text-rose-400'
                                : 'border-white/10 bg-white/5 text-[#8f9bc3]',
                            )}
                          >
                            {String(idx + 1).padStart(2, '0')}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-white truncate">{item.name}</span>
                              <span
                                className={cx(
                                  'rounded-md px-1.5 py-0.2 text-[10px] font-bold',
                                  isPositiveDriver
                                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                    : isNegativeRisk
                                    ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                                    : 'bg-white/10 text-[#8f9bc3] border border-white/10',
                                )}
                              >
                                {isPositiveDriver ? 'PROMOTE' : isNegativeRisk ? 'CHURN RISK FACTOR' : 'SKIP PRIORITY'}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#8f9bc3] truncate mt-0.5 max-w-md">{item.explanation}</p>
                          </div>
                        </div>

                        <div className="flex sm:flex-col items-end justify-between sm:justify-center shrink-0">
                          <span className={cx('text-sm font-bold', isPositiveDriver ? 'text-emerald-400' : isNegativeRisk ? 'text-rose-400' : 'text-white/80')}>
                            {fmtPts(item.lift)}
                          </span>
                          <span className="text-[10px] text-[#5e6b94]">Range: {fmtRange(item.lo, item.hi)} pts</span>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            ) : (
              <div className="mt-5">
                {loading ? (
                  <Skeleton className="h-[360px] rounded-xl" />
                ) : (
                  <ForestPlot
                    data={allFeatures as any}
                    selected={f?.id}
                    onSelect={(id) => setParams({ feature: id }, { replace: true })}
                  />
                )}
              </div>
            )}
          </div>

          <div className="mt-5 pt-3 border-t border-white/5 flex items-center justify-between text-xs text-[#8f9bc3]">
            <span>Click any feature card to inspect causal diagnostics</span>
            <span className="text-blue-400 font-medium">95% statistical confidence intervals</span>
          </div>
        </div>

        {/* Right Column Inspector */}
        {f && (
          <div className="col-span-12 lg:col-span-4 rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm flex flex-col justify-between">
            <div className="space-y-4">
              <div className="pb-3 border-b border-white/10 flex items-center justify-between">
                <div className="min-w-0">
                  <span className="text-[10px] font-mono text-[#00e5ff] uppercase block">Selected Feature</span>
                  <h2 className="text-base font-bold text-white truncate">{f.name}</h2>
                </div>
                <span
                  className={cx(
                    'rounded-lg px-2.5 py-0.5 text-[11px] font-bold shrink-0',
                    f.significant && f.lift > 0
                      ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                      : f.significant && f.lift < 0
                      ? 'border border-rose-500/30 bg-rose-500/15 text-rose-300'
                      : 'border border-amber-500/30 bg-amber-500/15 text-amber-300',
                  )}
                >
                  {f.significant ? (f.lift >= 0 ? 'Proven Driver' : 'Churn Risk Factor') : 'Confounded'}
                </span>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#121633] p-4">
                <span className="text-[10px] text-[#8f9bc3] uppercase tracking-wider block">True Causal Effect Magnitude</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className={cx('text-3xl font-extrabold', f.significant ? (f.lift >= 0 ? 'text-emerald-400' : 'text-rose-400') : 'text-white')}>
                    {fmtPts(f.lift)}
                  </span>
                  <span className="text-xs text-[#8f9bc3]">retention impact</span>
                </div>
                <span className="text-[11px] text-[#5e6b94] block mt-1">
                  95% CI: <strong className="text-white">{fmtRange(f.lo, f.hi)} pts</strong>
                </span>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#121633] p-4 space-y-2.5">
                <span className="text-[10px] text-[#8f9bc3] uppercase tracking-wider block">
                  Naive Correlation vs True Causation
                </span>
                <div className="space-y-2 text-xs">
                  <div>
                    <div className="flex justify-between text-[#8f9bc3] mb-1">
                      <span>Naive Comparison</span>
                      <span className="font-bold text-white">{fmtPts(f.naive)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full bg-slate-400 rounded-full" style={{ width: `${Math.min(100, Math.max(8, Math.abs(f.naive) * 2.5))}%` }} />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[#8f9bc3] mb-1">
                      <span>DoubleML Causal Estimate</span>
                      <span className={cx('font-bold', f.significant ? (f.lift >= 0 ? 'text-emerald-400' : 'text-rose-400') : 'text-white')}>
                        {fmtPts(f.lift)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className={cx('h-full rounded-full', f.significant ? (f.lift >= 0 ? 'bg-emerald-400' : 'bg-rose-400') : 'bg-blue-400')}
                        style={{ width: `${Math.min(100, Math.max(8, Math.abs(f.lift) * 2.5))}%` }}
                      />
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-[#8f9bc3] pt-2 border-t border-white/5 leading-relaxed">
                  {f.explanation}
                </p>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold text-white block">Evidence Scope</span>
                {f.responding.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {f.responding.map((s) => (
                      <SegmentChip key={s} id={s} />
                    ))}
                  </div>
                ) : (
                  <span className="text-xs text-[#5e6b94]">Evaluated across {fmtInt(f.sampleSize)} accounts</span>
                )}
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-white/5">
              <Link
                to="/recommendations"
                className="w-full flex items-center justify-between rounded-xl border border-blue-500/40 bg-blue-600/20 p-3 text-xs text-blue-300 hover:bg-blue-600/30 transition-all font-semibold"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Zap size={14} className="text-blue-400 shrink-0" />
                  <span className="truncate">
                    {linkedRecs[0] ? `View Strategy (${linkedRecs.length} active)` : 'View Strategy Recommendations'}
                  </span>
                </div>
                <ArrowRight size={13} className="shrink-0" />
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Comparison Chart */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm">
        <div className="pb-4 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">Correlation vs. True Causation Comparison</h2>
            <p className="text-xs text-[#8f9bc3] mt-0.5">
              Side-by-side comparison of naive user correlation vs. debiased DoubleML causal lift.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5 text-[#8f9bc3]">
              <span className="size-2.5 rounded-sm bg-slate-500" /> Naive Correlation
            </span>
            <span className="flex items-center gap-1.5 text-blue-400 font-semibold">
              <span className="size-2.5 rounded-sm bg-blue-500" /> True Causal Effect (DoubleML)
            </span>
          </div>
        </div>

        <div className="mt-5">
          {loading ? <Skeleton className="h-[220px] rounded-xl" /> : <NaiveVsCausalBars data={allFeatures as any} />}
        </div>
      </div>
    </div>
  )
}
