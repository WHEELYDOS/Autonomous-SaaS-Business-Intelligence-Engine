import { useState, useEffect } from 'react'
import { CheckCircle, XCircle, ChevronDown, ChevronUp, Calendar, User, Filter } from 'lucide-react'
import { api, type ApprovalHistoryRow } from '@/lib/api'
import { useDemoState } from '@/state/DemoState'
import { getDemoApprovalHistory } from '@/data/demoFullData'

/**
 * APPROVALS PAGE
 * Complete audit trail of all approval decisions
 */

export default function Approvals() {
  const { demoMode } = useDemoState()
  const [history, setHistory] = useState<ApprovalHistoryRow[]>([])
  const [total, setTotal] = useState(0)
  const [summary, setSummary] = useState({ total: 0, approved: 0, rejected: 0, auto: 0, manual: 0 })
  const [page, setPage] = useState(1)
  const [pageSize] = useState(20)
  const [loading, setLoading] = useState(true)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [demoTick, setDemoTick] = useState(0)

  // Filters
  const [decisionFilter, setDecisionFilter] = useState<string>('all')
  const [methodFilter, setMethodFilter] = useState<string>('all')
  const [dateFilter, setDateFilter] = useState<string>('30d')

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

  // Calculate date range based on filter
  const getDateRange = () => {
    const now = new Date()
    const today = now.toISOString()

    if (dateFilter === '7d') {
      const from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString()
      return { date_from: from, date_to: today }
    } else if (dateFilter === '30d') {
      const from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString()
      return { date_from: from, date_to: today }
    } else if (dateFilter === '90d') {
      const from = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString()
      return { date_from: from, date_to: today }
    }
    return {}
  }

  // Fetch approval history (or demo approvals in demo mode)
  useEffect(() => {
    if (demoMode) {
      let rows = getDemoApprovalHistory()
      if (decisionFilter !== 'all') rows = rows.filter((r) => r.decision === decisionFilter)
      if (methodFilter !== 'all') rows = rows.filter((r) => r.approval_method === methodFilter)

      const approved = rows.filter((r) => r.decision === 'approved').length
      const rejected = rows.filter((r) => r.decision === 'rejected').length
      const auto = rows.filter((r) => r.approval_method === 'auto').length
      const manual = rows.filter((r) => r.approval_method === 'manual').length
      setSummary({ total: rows.length, approved, rejected, auto, manual })
      setTotal(rows.length)
      const start = (page - 1) * pageSize
      setHistory(rows.slice(start, start + pageSize))
      setLoading(false)
      return
    }

    const fetchHistory = async () => {
      setLoading(true)
      try {
        const dateRange = getDateRange()
        const result = await api.approvals({
          page,
          page_size: pageSize,
          decision: decisionFilter === 'all' ? undefined : decisionFilter,
          approval_method: methodFilter === 'all' ? undefined : methodFilter,
          ...dateRange,
        })
        setHistory(result.history)
        setTotal(result.total)
        if (result.summary) {
          setSummary(result.summary)
        } else {
          setSummary({
            total: result.total,
            approved: result.history.filter((h) => h.decision === 'approved').length,
            rejected: result.history.filter((h) => h.decision === 'rejected').length,
            auto: result.history.filter((h) => h.approval_method === 'auto').length,
            manual: result.history.filter((h) => h.approval_method === 'manual').length,
          })
        }
      } catch (error) {
        console.error('Failed to fetch approval history:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchHistory()
  }, [demoMode, demoTick, page, pageSize, decisionFilter, methodFilter, dateFilter])

  const totalApprovals = summary.approved
  const totalRejections = summary.rejected
  const autoApprovals = summary.auto
  const totalDecisions = summary.total
  const approvalRate = totalDecisions > 0 ? Math.round((totalApprovals / totalDecisions) * 100) : 0
  const dateRangeLabel =
    dateFilter === 'all' ? 'All Time' : `Last ${dateFilter}`

  // Format date/time
  const formatDateTime = (iso: string) => {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return iso
    if (demoMode) {
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    }
    const now = new Date()
    const diff = now.getTime() - date.getTime()
    const mins = Math.floor(diff / 60000)

    if (mins < 1) return 'just now'
    if (mins < 60) return `${mins}m ago`
    const hours = Math.floor(mins / 60)
    if (hours < 24) return `${hours}h ago`
    const days = Math.floor(hours / 24)
    if (days < 7) return `${days}d ago`

    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  }

  const totalPages = Math.ceil(total / pageSize)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold mb-2">Approval History</h1>
        <p className="text-text-2">Complete audit trail of all recommendation decisions</p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card">
          <div className="text-sm text-text-3 mb-1">Total Approvals ({demoMode ? 'Demo' : dateRangeLabel})</div>
          <div className="text-2xl font-bold">{totalApprovals}</div>
        </div>
        <div className="card">
          <div className="text-sm text-text-3 mb-1">Approval Rate</div>
          <div className="text-2xl font-bold text-success">{approvalRate}%</div>
        </div>
        <div className="card">
          <div className="text-sm text-text-3 mb-1">Auto-Approved</div>
          <div className="text-2xl font-bold text-warning">{autoApprovals}</div>
        </div>
        <div className="card">
          <div className="text-sm text-text-3 mb-1">Rejected</div>
          <div className="text-2xl font-bold text-danger">{totalRejections}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="card">
        <div className="flex items-center gap-2 mb-4">
          <Filter size={18} className="text-text-3" />
          <h3 className="font-semibold">Filters</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm text-text-3 mb-2">Date Range</label>
            <select
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value)
                setPage(1)
              }}
              className="w-full px-3 py-2 bg-elevated border border-border rounded-lg text-sm"
            >
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
              <option value="all">All time</option>
            </select>
          </div>
          <div>
            <label className="block text-sm text-text-3 mb-2">Decision Type</label>
            <select
              value={decisionFilter}
              onChange={(e) => {
                setDecisionFilter(e.target.value)
                setPage(1)
              }}
              className="w-full px-3 py-2 bg-elevated border border-border rounded-lg text-sm"
            >
              <option value="all">All decisions</option>
              <option value="approved">Approved only</option>
              <option value="rejected">Rejected only</option>
            </select>
          </div>
          <div>
            <label className="block text-sm text-text-3 mb-2">Approval Method</label>
            <select
              value={methodFilter}
              onChange={(e) => {
                setMethodFilter(e.target.value)
                setPage(1)
              }}
              className="w-full px-3 py-2 bg-elevated border border-border rounded-lg text-sm"
            >
              <option value="all">All methods</option>
              <option value="manual">Manual only</option>
              <option value="auto">Auto-approved only</option>
            </select>
          </div>
        </div>
      </div>

      {/* History Table */}
      <div className="card">
        {loading ? (
          <div className="text-center py-12 text-text-3">Loading approval history...</div>
        ) : history.length === 0 ? (
          <div className="text-center py-12">
            <Calendar size={48} className="mx-auto mb-4 text-text-3" />
            <h3 className="text-lg font-semibold mb-2">No approvals found</h3>
            <p className="text-text-2">Try adjusting your filters or date range</p>
          </div>
        ) : (
          <div className="space-y-3">
            {history.map((item) => {
              const isExpanded = expandedId === item.approval_id
              const isApproved = item.decision === 'approved'
              const isAuto = item.approval_method === 'auto'

              return (
                <div
                  key={item.approval_id}
                  className="border border-border rounded-lg p-4 hover:bg-elevated/50 transition-colors"
                >
                  {/* Header Row */}
                  <div className="flex items-start justify-between gap-4 mb-3">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        {isApproved ? (
                          <CheckCircle size={18} className="text-success" />
                        ) : (
                          <XCircle size={18} className="text-danger" />
                        )}
                        <span className="font-semibold">
                          {item.ai_justification?.substring(0, 80) || 'Recommendation'}
                          {item.ai_justification && item.ai_justification.length > 80 ? '...' : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-sm text-text-3">
                        <div className="flex items-center gap-1">
                          <Calendar size={14} />
                          <span>{formatDateTime(item.decided_at)}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <User size={14} />
                          <span>{item.decided_by}</span>
                        </div>
                        {item.segment_label && (
                          <span className="badge badge-info">{item.segment_label}</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`badge ${
                          isApproved ? 'badge-success' : 'badge-danger'
                        }`}
                      >
                        {item.decision}
                      </span>
                      <span
                        className={`badge ${
                          isAuto ? 'badge-warning' : 'badge-info'
                        }`}
                      >
                        {isAuto ? 'Auto' : 'Manual'}
                      </span>
                      {item.action_status && (
                        <span
                          className={`badge ${
                            item.action_status === 'executed'
                              ? 'badge-success'
                              : item.action_status === 'failed'
                              ? 'badge-danger'
                              : 'badge-warning'
                          }`}
                        >
                          {item.action_status}
                        </span>
                      )}
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : item.approval_id)}
                        className="btn btn-ghost btn-sm"
                      >
                        {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                    </div>
                  </div>

                  {/* Expanded Details */}
                  {isExpanded && (
                    <div className="mt-4 pt-4 border-t border-border space-y-3 animate-slide-down">
                      {/* Full AI Justification */}
                      {item.ai_justification && (
                        <div>
                          <h4 className="text-sm font-semibold text-text-3 mb-2">
                            AI Justification at Approval Time
                          </h4>
                          <p className="text-sm text-text-2 leading-relaxed bg-elevated p-3 rounded-lg">
                            {item.ai_justification}
                          </p>
                        </div>
                      )}

                      {/* Rejection Reason */}
                      {item.reject_reason && (
                        <div>
                          <h4 className="text-sm font-semibold text-text-3 mb-2">
                            Rejection Reason
                          </h4>
                          <p className="text-sm text-text-2 bg-elevated p-3 rounded-lg">
                            {item.reject_reason}
                          </p>
                        </div>
                      )}

                      {/* Action Result */}
                      {item.action_result && (
                        <div>
                          <h4 className="text-sm font-semibold text-text-3 mb-2">
                            Execution Result
                          </h4>
                          <div className="text-sm bg-elevated p-3 rounded-lg font-mono">
                            <pre className="whitespace-pre-wrap text-text-2">
                              {JSON.stringify(item.action_result, null, 2)}
                            </pre>
                          </div>
                        </div>
                      )}

                      {/* Metadata */}
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                        <div>
                          <div className="text-text-3 mb-1">Approval ID</div>
                          <div className="font-mono text-xs">{item.approval_id}</div>
                        </div>
                        <div>
                          <div className="text-text-3 mb-1">Recommendation ID</div>
                          <div className="font-mono text-xs">{item.recommendation_id}</div>
                        </div>
                        {item.estimated_impact !== null && (
                          <div>
                            <div className="text-text-3 mb-1">Estimated Impact</div>
                            <div className="font-semibold">
                              {item.estimated_impact > 0 ? '+' : ''}
                              {item.estimated_impact.toFixed(2)}
                            </div>
                          </div>
                        )}
                        {item.segment_id !== null && (
                          <div>
                            <div className="text-text-3 mb-1">Segment ID</div>
                            <div>{item.segment_id}</div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* Pagination */}
        {!loading && totalPages > 1 && (
          <div className="flex items-center justify-between mt-6 pt-4 border-t border-border">
            <div className="text-sm text-text-3">
              Showing {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, total)} of {total} approvals
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="btn btn-secondary btn-sm"
              >
                Previous
              </button>
              <span className="text-sm text-text-2">
                Page {page} of {totalPages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="btn btn-secondary btn-sm"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
