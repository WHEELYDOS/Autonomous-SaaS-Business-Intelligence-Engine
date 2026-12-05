import { useEffect, useMemo, useState } from 'react'
import { useNavigate, Link } from 'react-router'
import {
  TrendingUp,
  AlertCircle,
  CheckCircle,
  Clock,
  DollarSign,
  Users,
  ArrowUpRight,
} from 'lucide-react'
import { fmtInt, fmtMoney } from '@/lib/format'
import { useApp } from '@/state/AppState'
import { useOverview, useSegments } from '@/lib/hooks'
import { useDemoState } from '@/state/DemoState'
import {
  DEMO_CUSTOMERS_BY_DAY,
  getDemoActions,
  getDemoOverview,
} from '@/data/demoFullData'
import { headline } from '@/data/mock'

/**
 * MANAGEMENT DASHBOARD
 * Clean, focused, decision-first — all figures computed from real backend or coherent demo state.
 */

export default function Overview() {
  const { state, pendingIds } = useApp()
  const { data: overview } = useOverview()
  const { data: liveSegments } = useSegments()
  const navigate = useNavigate()
  const { demoMode, currentDay } = useDemoState()
  const [, setDemoTick] = useState(0)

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

  const demoData = demoMode ? getDemoOverview(currentDay) : null

  // Core metrics — Demo Mode uses coherent demo computation; Normal Mode uses real backend API
  const totalAccounts = demoMode
    ? 2450
    : (overview?.accounts ?? (state.backendReady ? 0 : headline.accounts))
  const totalMrr = demoData?.mrr ?? overview?.mrr ?? (state.backendReady ? 0 : headline.mrr)
  const atRiskAccounts = demoData?.atRisk ?? overview?.at_risk ?? (state.backendReady ? 0 : headline.atRisk)
  const mrrAtRisk = demoData?.mrrAtRisk ?? overview?.mrr_at_risk ?? (state.backendReady ? 0 : headline.mrrAtRisk)
  const mrrAtRiskShare = demoMode
    ? (totalMrr > 0 ? Number(((mrrAtRisk / totalMrr) * 100).toFixed(1)) : 0)
    : (overview?.mrr_at_risk_share ?? (totalMrr > 0 ? Number(((mrrAtRisk / totalMrr) * 100).toFixed(1)) : 0))
  const churnRate = demoData?.churn90 ?? overview?.churn_90 ?? (state.backendReady ? 0 : headline.churn90)
  const retentionRate = Math.max(0, Math.min(100, 100 - churnRate))

  const liveActionsCount = state.log.filter((l) =>
    ['executed', 'dry-run', 'queued', 'running'].includes(String(l.status).toLowerCase()),
  ).length
  const activeCampaigns = demoData
    ? demoData.activeCampaigns
    : (liveActionsCount || overview?.actions_executed_30d || 0)

  const pendingCount = demoData ? demoData.pendingRecommendations : pendingIds.length

  const pendingOpportunityMrr = useMemo(() => {
    if (demoMode) {
      return mrrAtRisk
    }
    const pendingSet = new Set(pendingIds)
    const sumFromRecs = state.backendRecs
      .filter((r) => pendingSet.has(r.recommendation_id || r.id))
      .reduce((sum, r) => sum + (r.mrr_retained || 0), 0)
    return sumFromRecs > 0 ? sumFromRecs : mrrAtRisk
  }, [demoMode, mrrAtRisk, pendingIds, state.backendRecs])

  // Top at-risk segments — aggregated from demo customers in demo mode, or real /api/segments in normal mode
  const topRisks = useMemo(() => {
    if (demoMode) {
      const custs = DEMO_CUSTOMERS_BY_DAY[Math.max(1, Math.min(5, currentDay))] || []
      const grouped = new Map<string, { accounts: number; mrr: number; riskSum: number; action: string }>()
      for (const c of custs) {
        const cur = grouped.get(c.segment) ?? { accounts: 0, mrr: 0, riskSum: 0, action: c.recommendation }
        cur.accounts += 1
        cur.mrr += c.mrr
        cur.riskSum += c.riskScore
        grouped.set(c.segment, cur)
      }
      return Array.from(grouped.entries())
        .map(([segment, v]) => ({
          segment,
          accounts: v.accounts,
          mrr: v.mrr,
          avgRisk: Math.round(v.riskSum / v.accounts),
          action: v.action,
        }))
        .sort((a, b) => b.mrr - a.mrr)
        .slice(0, 3)
    }

    if (liveSegments && liveSegments.length > 0) {
      return [...liveSegments]
        .sort((a, b) => b.mrr_at_risk - a.mrr_at_risk)
        .slice(0, 3)
        .map((s) => {
          const rec = state.backendRecs.find((r) => r.segment_id === s.cluster_id || r.segment_label === s.name)
          return {
            segment: s.name,
            accounts: s.at_risk,
            mrr: s.mrr_at_risk,
            avgRisk: Math.round(s.avg_risk),
            action: rec ? rec.action_type : `${s.at_risk.toLocaleString('en-US')} at-risk accounts`,
          }
        })
    }

    return []
  }, [demoMode, currentDay, liveSegments, state.backendRecs])

  // Recent actions — from demo approvals in demo mode, or real state.log in normal mode
  const recentActions = useMemo(() => {
    if (demoMode) {
      return getDemoActions(currentDay).slice(0, 5).map((a) => ({
        name: a.recommendation,
        accounts: a.accounts,
        status: a.status === 'Executed' ? 'success' : 'in_progress',
        result: a.result || (a.status === 'Running' ? 'In progress' : 'Queued'),
      }))
    }
    return state.log.slice(0, 5).map((l) => ({
      name: l.recommendation,
      accounts: l.accounts,
      status: String(l.status).toLowerCase() === 'executed' ? 'success' : 'in_progress',
      result: l.result || l.status,
    }))
  }, [demoMode, currentDay, state.log])

  return (
    <div className="space-y-6">
      {/* Pending Approvals Alert */}
      {pendingCount > 0 && (
        <div className="bg-warning/10 border border-warning rounded-xl p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5">
                <Clock size={20} className="text-warning" />
              </div>
              <div>
                <h3 className="font-semibold text-white mb-1">
                  {pendingCount} Recommendation{pendingCount > 1 ? 's' : ''} Awaiting Approval
                </h3>
                <p className="text-sm text-text-2">
                  Estimated {fmtMoney(pendingOpportunityMrr)}/month in retention opportunity ready for review
                </p>
              </div>
            </div>
            <button
              onClick={() => navigate('/recommendations')}
              className="btn btn-primary whitespace-nowrap"
            >
              Review Now
            </button>
          </div>
        </div>
      )}

      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total MRR */}
        <div className="card">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm text-text-2">Monthly Revenue</span>
            <DollarSign size={18} className="text-text-3" />
          </div>
          <div className="text-3xl font-bold mb-1">{fmtMoney(totalMrr)}</div>
          <div className="flex items-center gap-1 text-sm text-text-2">
            <span>{fmtInt(totalAccounts)} total accounts</span>
          </div>
        </div>

        {/* At Risk */}
        <div className="card border-danger/20">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm text-text-2">Revenue at Risk</span>
            <AlertCircle size={18} className="text-danger" />
          </div>
          <div className="text-3xl font-bold mb-1 text-danger">{fmtMoney(mrrAtRisk)}</div>
          <div className="flex items-center gap-1 text-sm text-text-2">
            <span>{fmtInt(atRiskAccounts)} accounts ({mrrAtRiskShare}% of MRR)</span>
          </div>
        </div>

        {/* Retention Rate */}
        <div className="card">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm text-text-2">90-Day Retention Rate</span>
            <Users size={18} className="text-text-3" />
          </div>
          <div className="text-3xl font-bold mb-1">{retentionRate.toFixed(1)}%</div>
          <div className="flex items-center gap-1 text-sm text-success">
            <TrendingUp size={14} />
            <span>{churnRate.toFixed(1)}% projected 90d churn</span>
          </div>
        </div>

        {/* Active Interventions */}
        <div className="card border-info/20">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm text-text-2">Active Campaigns</span>
            <CheckCircle size={18} className="text-info" />
          </div>
          <div className="text-3xl font-bold mb-1">{activeCampaigns}</div>
          <div className="flex items-center gap-1 text-sm text-text-2">
            <span>{activeCampaigns === 0 ? 'None launched yet' : 'Approved interventions'}</span>
          </div>
        </div>
      </div>

      {/* Top At-Risk Segments */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-semibold">At-Risk Segments</h2>
          <span className="text-sm text-text-2">Sorted by revenue at risk</span>
        </div>

        {topRisks.length === 0 ? (
          <div className="p-6 text-center text-sm text-text-2 bg-elevated rounded-lg border border-border">
            No at-risk segments in the current cohort.
          </div>
        ) : (
          <div className="space-y-3">
            {topRisks.map((risk, idx) => (
              <div
                key={idx}
                className="p-4 bg-elevated rounded-lg border border-border hover:border-border-hover transition-all cursor-pointer"
                onClick={() => navigate('/at-risk')}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="font-semibold text-white">{risk.segment}</h3>
                      <span className="badge badge-danger">
                        {risk.avgRisk}% avg risk
                      </span>
                    </div>
                    <div className="flex items-center gap-4 text-sm text-text-2">
                      <span>{fmtInt(risk.accounts)} at-risk accounts</span>
                      <span>•</span>
                      <span className="text-danger font-semibold">{fmtMoney(risk.mrr)}/mo at risk</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm text-info font-medium mb-1">{risk.action}</div>
                    <ArrowUpRight size={16} className="text-text-3 ml-auto" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 pt-4 border-t border-border">
          <Link
            to="/at-risk"
            className="text-sm text-accent hover:text-accent-hover font-medium inline-flex items-center gap-1"
          >
            View all at-risk customers
            <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>

      {/* Recent Actions */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-semibold">Recent Actions</h2>
          <span className="text-sm text-text-2">{demoMode ? `Through Day ${currentDay}` : 'Latest execution log'}</span>
        </div>

        {recentActions.length === 0 ? (
          <div className="p-6 text-center text-sm text-text-2 bg-elevated rounded-lg border border-border">
            No actions executed yet. Approve a recommendation to launch an intervention.
          </div>
        ) : (
          <div className="space-y-3">
            {recentActions.map((action, idx) => (
              <div
                key={idx}
                className="p-4 bg-elevated rounded-lg border border-border"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 flex-1">
                    <div
                      className={`p-2 rounded-lg ${
                        action.status === 'success'
                          ? 'bg-success-light text-success'
                          : 'bg-info-light text-info'
                      }`}
                    >
                      {action.status === 'success' ? (
                        <CheckCircle size={18} />
                      ) : (
                        <Clock size={18} />
                      )}
                    </div>
                    <div>
                      <div className="font-medium text-white mb-1">{action.name}</div>
                      <div className="text-sm text-text-2">{fmtInt(action.accounts)} accounts</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      className={`text-sm font-semibold ${
                        action.status === 'success' ? 'text-success' : 'text-info'
                      }`}
                    >
                      {action.result}
                    </div>
                    <div className="text-xs text-text-3 uppercase mt-1">
                      {action.status === 'success' ? 'Completed' : 'In Progress'}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 pt-4 border-t border-border">
          <Link
            to="/results"
            className="text-sm text-accent hover:text-accent-hover font-medium inline-flex items-center gap-1"
          >
            View all actions & results
            <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>
    </div>
  )
}
