import { useEffect, useMemo, useState } from 'react'
import {
  TrendingUp,
  CheckCircle,
  XCircle,
  Clock,
  DollarSign,
  Users,
  Calendar,
  BarChart3,
} from 'lucide-react'
import { fmtInt, fmtMoney } from '@/lib/format'
import { useApp } from '@/state/AppState'
import { useDemoState } from '@/state/DemoState'
import { getDemoActions } from '@/data/demoFullData'

/**
 * RESULTS PAGE
 * Track ROI and effectiveness of executed retention actions
 */

interface ActionResult {
  id: string
  name: string
  segment: string
  launchedDate: string
  targetAccounts: number
  status: 'success' | 'in_progress' | 'failed'
  retentionImprovement: number
  costPerMonth: number
  mrrSaved: number
  roi: number
}

export default function Results() {
  const { state } = useApp()
  const { demoMode, currentDay } = useDemoState()
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d')
  const [filterStatus, setFilterStatus] = useState<'all' | 'success' | 'in_progress' | 'failed'>('all')
  const [demoTick, setDemoTick] = useState(0)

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

  const actions: ActionResult[] = useMemo(() => {
    if (demoMode) {
      return getDemoActions(currentDay).map((a) => ({
        id: a.id,
        name: a.recommendation,
        segment: a.segment,
        launchedDate: a.decidedAt,
        targetAccounts: a.accounts,
        status: a.status === 'Executed' ? 'success' : 'in_progress',
        retentionImprovement: a.retentionLift,
        costPerMonth: a.costPerMonth,
        mrrSaved: a.mrrSaved,
        roi: a.roi,
      }))
    }

    return state.log.map((row) => {
      const matchedRec = state.backendRecs.find((r) => (r.recommendation_id || r.id) === row.recId)
      const lowerStatus = String(row.status).toLowerCase()
      const status: 'success' | 'in_progress' | 'failed' =
        lowerStatus === 'failed'
          ? 'failed'
          : lowerStatus === 'executed'
            ? 'success'
            : 'in_progress'
      const mrrSaved = status === 'success' ? Number(matchedRec?.mrr_retained ?? 0) : 0
      const retentionImprovement =
        matchedRec && row.accounts > 0
          ? Number((((matchedRec.expected_saved ?? Math.abs(matchedRec.estimated_impact || 0)) / row.accounts) * 100).toFixed(1))
          : 0
      const costPerMonth = 0
      const roi = costPerMonth > 0 ? Math.round(((mrrSaved - costPerMonth) / costPerMonth) * 100) : (mrrSaved > 0 ? 100 : 0)

      return {
        id: row.id,
        name: row.recommendation,
        segment: matchedRec?.segment_label || (typeof row.segment === 'string' ? row.segment : 'Target Segment'),
        launchedDate: row.time,
        targetAccounts: row.accounts,
        status,
        retentionImprovement,
        costPerMonth,
        mrrSaved,
        roi,
      }
    })
  }, [demoMode, currentDay, demoTick, state.log, state.backendRecs])

  const filteredActions = actions.filter((action) => {
    if (filterStatus !== 'all' && action.status !== filterStatus) return false
    return true
  })

  // Calculate totals safely (avoid division by zero / NaN)
  const totalMrrSaved = filteredActions.reduce((sum, a) => sum + a.mrrSaved, 0)
  const avgRetentionImprovement =
    filteredActions.length > 0
      ? filteredActions.reduce((sum, a) => sum + a.retentionImprovement, 0) / filteredActions.length
      : 0
  const successRate =
    filteredActions.length > 0
      ? (filteredActions.filter((a) => a.status === 'success').length / filteredActions.length) * 100
      : 0
  const totalReached = filteredActions.reduce((sum, a) => sum + a.targetAccounts, 0)
  const bestCampaign = useMemo(
    () => (actions.length > 0 ? [...actions].sort((a, b) => b.mrrSaved - a.mrrSaved)[0] : null),
    [actions],
  )

  const getStatusIcon = (status: string) => {
    if (status === 'success') return <CheckCircle size={18} className="text-success" />
    if (status === 'in_progress') return <Clock size={18} className="text-warning" />
    return <XCircle size={18} className="text-danger" />
  }

  const getStatusColor = (status: string) => {
    if (status === 'success') return 'badge-success'
    if (status === 'in_progress') return 'badge-warning'
    return 'badge-danger'
  }

  const getStatusLabel = (status: string) => {
    if (status === 'success') return 'Completed'
    if (status === 'in_progress') return 'In Progress'
    return 'Failed'
  }

  const formatLaunchLabel = (val: string) => {
    const parsed = new Date(val)
    if (Number.isNaN(parsed.getTime())) return val
    return parsed.toLocaleDateString()
  }

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-lg bg-success-light">
              <DollarSign size={20} className="text-success" />
            </div>
            <span className="text-sm text-text-2">Total MRR Saved</span>
          </div>
          <div className="text-3xl font-bold text-success">{fmtMoney(totalMrrSaved)}</div>
          <div className="text-sm text-text-2 mt-1">{fmtMoney(totalMrrSaved * 12)} ARR</div>
        </div>

        <div className="card">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-lg bg-info-light">
              <TrendingUp size={20} className="text-info" />
            </div>
            <span className="text-sm text-text-2">Avg Retention Lift</span>
          </div>
          <div className="text-3xl font-bold">{avgRetentionImprovement.toFixed(1)}%</div>
          <div className="text-sm text-text-2 mt-1">Across {filteredActions.length} campaign{filteredActions.length === 1 ? '' : 's'}</div>
        </div>

        <div className="card">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-lg bg-success-light">
              <BarChart3 size={20} className="text-success" />
            </div>
            <span className="text-sm text-text-2">Completion Rate</span>
          </div>
          <div className="text-3xl font-bold">{filteredActions.length > 0 ? `${successRate.toFixed(0)}%` : '—'}</div>
          <div className="text-sm text-text-2 mt-1">
            {filteredActions.filter((a) => a.status === 'success').length} of {filteredActions.length} actions
          </div>
        </div>

        <div className="card">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-lg bg-info-light">
              <Users size={20} className="text-info" />
            </div>
            <span className="text-sm text-text-2">Total Reached</span>
          </div>
          <div className="text-3xl font-bold">
            {fmtInt(totalReached)}
          </div>
          <div className="text-sm text-text-2 mt-1">Customer accounts</div>
        </div>
      </div>

      {/* Filters */}
      <div className="card">
        <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
          <div className="flex items-center gap-4">
            <span className="text-sm text-text-2">Filter by status:</span>
            <div className="flex gap-2">
              {(['all', 'success', 'in_progress', 'failed'] as const).map((status) => (
                <button
                  key={status}
                  onClick={() => setFilterStatus(status)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                    filterStatus === status
                      ? 'bg-accent text-white'
                      : 'bg-elevated text-text-2 hover:bg-hover'
                  }`}
                >
                  {status === 'all' ? 'All' : getStatusLabel(status)}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Calendar size={18} className="text-text-3" />
            <select
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value as any)}
              className="bg-surface border-border"
            >
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
              <option value="all">All time</option>
            </select>
          </div>
        </div>
      </div>

      {/* Actions List */}
      <div className="space-y-4">
        {filteredActions.length === 0 ? (
          <div className="card text-center py-12">
            <BarChart3 size={48} className="mx-auto mb-4 text-text-3" />
            <h3 className="text-lg font-semibold mb-2">No Campaign Results Yet</h3>
            <p className="text-text-2">
              Approve recommendations to launch interventions and track retention impact and ROI here.
            </p>
          </div>
        ) : (
          filteredActions.map((action) => (
            <div key={action.id} className="card">
              <div className="flex items-start justify-between gap-4 mb-4">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    {getStatusIcon(action.status)}
                    <h3 className="text-lg font-semibold">{action.name}</h3>
                    <span className={`badge ${getStatusColor(action.status)}`}>
                      {getStatusLabel(action.status)}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-sm text-text-2">
                    <span className="badge badge-info">{action.segment}</span>
                    <span>•</span>
                    <span>Launched {formatLaunchLabel(action.launchedDate)}</span>
                    <span>•</span>
                    <span>{fmtInt(action.targetAccounts)} accounts</span>
                  </div>
                </div>
              </div>

              {/* Metrics Grid */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 bg-elevated rounded-lg">
                <div>
                  <div className="text-xs text-text-3 mb-1">Retention Improvement</div>
                  <div
                    className={`text-xl font-bold ${
                      action.retentionImprovement > 0
                        ? 'text-success'
                        : action.retentionImprovement < 0
                        ? 'text-danger'
                        : 'text-text-2'
                    }`}
                  >
                    {action.retentionImprovement > 0 ? '+' : ''}
                    {action.retentionImprovement.toFixed(1)}%
                  </div>
                </div>

                <div>
                  <div className="text-xs text-text-3 mb-1">MRR Saved</div>
                  <div
                    className={`text-xl font-bold ${
                      action.mrrSaved > 0 ? 'text-success' : action.mrrSaved < 0 ? 'text-danger' : 'text-text-2'
                    }`}
                  >
                    {action.mrrSaved > 0 ? '+' : ''}
                    {fmtMoney(action.mrrSaved)}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-text-3 mb-1">Monthly Cost</div>
                  <div className="text-xl font-bold text-danger">
                    {action.costPerMonth > 0 ? `-${fmtMoney(action.costPerMonth)}` : fmtMoney(0)}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-text-3 mb-1">ROI</div>
                  <div
                    className={`text-xl font-bold ${
                      action.roi > 100 ? 'text-success' : action.roi < 0 ? 'text-danger' : 'text-warning'
                    }`}
                  >
                    {action.roi > 0 ? '+' : ''}
                    {action.roi}%
                  </div>
                </div>
              </div>

              {action.status === 'in_progress' && (
                <div className="mt-4 p-3 bg-warning-light rounded-lg border border-warning/30">
                  <div className="flex items-center gap-2 text-sm text-text-2">
                    <Clock size={16} className="text-warning" />
                    <span>Campaign is active. Outcome tracking updates as accounts progress.</span>
                  </div>
                </div>
              )}

              {action.status === 'success' && action.roi > 100 && (
                <div className="mt-4 p-3 bg-success-light rounded-lg border border-success/30">
                  <div className="flex items-center gap-2 text-sm">
                    <TrendingUp size={16} className="text-success" />
                    <span className="font-medium text-success">
                      Completed campaign: {fmtMoney(action.mrrSaved)}/mo MRR protected ({action.roi}% ROI)
                    </span>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Key Insights */}
      {bestCampaign && (
        <div className="card bg-info-light border-info/30">
          <h3 className="font-semibold mb-3 flex items-center gap-2">
            <BarChart3 size={20} className="text-info" />
            Key Insights
          </h3>
          <div className="space-y-2 text-sm text-text-2">
            <p>
              • Top campaign by protected MRR: <span className="font-semibold text-white">{bestCampaign.name}</span>{' '}
              ({fmtMoney(bestCampaign.mrrSaved)}/mo saved across {fmtInt(bestCampaign.targetAccounts)} accounts)
            </p>
            <p>
              • Active reach: <span className="font-semibold text-white">{fmtInt(totalReached)} accounts</span> enrolled across {actions.length} approved action{actions.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
