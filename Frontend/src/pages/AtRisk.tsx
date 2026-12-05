import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  TrendingDown,
  AlertCircle,
  Search,
  ArrowUpDown,
  Filter,
  Download,
  Mail,
  DollarSign,
  Calendar,
  ArrowUpRight,
} from 'lucide-react'
import { api, type Customer as ApiCustomer } from '@/lib/api'
import { fmtInt, fmtMoney } from '@/lib/format'
import { useApp } from '@/state/AppState'
import { useDemoState } from '@/state/DemoState'
import { DEMO_CUSTOMERS_BY_DAY } from '@/data/demoFullData'

/**
 * AT-RISK CUSTOMERS PAGE
 * Shows all customers likely to churn with actionable details
 */

export interface Customer {
  id: string
  name: string
  mrr: number
  riskScore: number
  tenure: number
  segment: string
  primaryReason: string
  lastContact: string
  recommendation: string
  daysUntilChurn?: number
}

export const FALLBACK_AT_RISK_CUSTOMERS: Customer[] = [
  {
    id: 'CUST-001',
    name: 'Acme Corp',
    mrr: 2400,
    riskScore: 87,
    tenure: 8,
    segment: 'Month-to-Month',
    primaryReason: 'No long-term contract',
    lastContact: '2 days ago',
    recommendation: 'Offer annual contract discount',
    daysUntilChurn: 18,
  },
  {
    id: 'CUST-002',
    name: 'TechStart Inc',
    mrr: 1800,
    riskScore: 82,
    tenure: 3,
    segment: 'New Customer',
    primaryReason: 'Low engagement',
    lastContact: '1 week ago',
    recommendation: 'Onboarding check-in call',
    daysUntilChurn: 24,
  },
  {
    id: 'CUST-003',
    name: 'Global Solutions',
    mrr: 3600,
    riskScore: 78,
    tenure: 14,
    segment: 'No Support',
    primaryReason: 'Never engaged support',
    lastContact: '3 days ago',
    recommendation: 'Free tech support trial',
    daysUntilChurn: 31,
  },
  {
    id: 'CUST-004',
    name: 'DataFlow Systems',
    mrr: 1200,
    riskScore: 75,
    tenure: 5,
    segment: 'Month-to-Month',
    primaryReason: 'Price sensitivity',
    lastContact: '1 day ago',
    recommendation: 'Retention discount',
    daysUntilChurn: 29,
  },
  {
    id: 'CUST-005',
    name: 'CloudNine Ltd',
    mrr: 2800,
    riskScore: 71,
    tenure: 11,
    segment: 'Fiber Users',
    primaryReason: 'Service dissatisfaction',
    lastContact: '5 days ago',
    recommendation: 'Priority support upgrade',
    daysUntilChurn: 36,
  },
]

export default function AtRisk() {
  const navigate = useNavigate()
  const { state } = useApp()
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState<'risk' | 'mrr' | 'tenure'>('risk')
  const [filterSegment, setFilterSegment] = useState('all')
  const { demoMode, currentDay } = useDemoState()

  const [liveCustomers, setLiveCustomers] = useState<Customer[] | null>(null)
  const [liveTotalAtRisk, setLiveTotalAtRisk] = useState<number | null>(null)
  const [liveMrrAtRisk, setLiveMrrAtRisk] = useState<number | null>(null)

  useEffect(() => {
    if (demoMode || !state.backendReady) return
    let cancelled = false

    Promise.all([
      api.customers({ page: 1, page_size: 100, min_risk: 30, sort_by: 'risk_score', sort_dir: 'desc' }),
      api.overview(),
    ])
      .then(([custPage, ov]) => {
        if (cancelled) return
        const mapped: Customer[] = custPage.customers.map((c: ApiCustomer) => {
          const reasonLabel = c.reason ? c.reason.charAt(0).toUpperCase() + c.reason.slice(1) : 'Mixed'
          return {
            id: c.customer_id,
            name: c.name || c.customer_id,
            mrr: c.mrr,
            riskScore: c.risk_score <= 1 ? Math.round(c.risk_score * 100) : Math.round(c.risk_score),
            tenure: c.tenure_months,
            segment: c.segment_label || 'Segment',
            primaryReason: reasonLabel,
            lastContact: c.plan || 'Active account',
            recommendation:
              c.reason === 'payment'
                ? 'Enable auto-pay / annual discount'
                : c.reason === 'dissatisfaction'
                  ? 'Proactive CS support outreach'
                  : 'Targeted retention intervention',
            daysUntilChurn: c.days ?? undefined,
          }
        })
        setLiveCustomers(mapped)
        setLiveTotalAtRisk(ov.at_risk)
        setLiveMrrAtRisk(ov.mrr_at_risk)
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [demoMode, state.backendReady])

  const customers: Customer[] = useMemo(() => {
    if (demoMode) {
      return DEMO_CUSTOMERS_BY_DAY[Math.max(1, Math.min(5, currentDay))] || []
    }
    if (state.backendReady && liveCustomers) {
      return liveCustomers
    }
    return FALLBACK_AT_RISK_CUSTOMERS
  }, [demoMode, currentDay, state.backendReady, liveCustomers])

  const segmentOptions = useMemo(() => {
    return Array.from(new Set(customers.map((c) => c.segment)))
  }, [customers])

  const totalAtRisk = !demoMode && state.backendReady && liveTotalAtRisk !== null
    ? liveTotalAtRisk
    : customers.length
  const totalMrrAtRisk = !demoMode && state.backendReady && liveMrrAtRisk !== null
    ? liveMrrAtRisk
    : customers.reduce((sum, c) => sum + c.mrr, 0)
  const avgRiskScore = customers.length > 0
    ? customers.reduce((sum, c) => sum + c.riskScore, 0) / customers.length
    : 0

  const filteredCustomers = customers
    .filter((c) => {
      if (filterSegment !== 'all' && c.segment !== filterSegment) return false
      if (
        searchQuery &&
        !c.name.toLowerCase().includes(searchQuery.toLowerCase()) &&
        !c.id.toLowerCase().includes(searchQuery.toLowerCase())
      ) {
        return false
      }
      return true
    })
    .sort((a, b) => {
      if (sortBy === 'risk') return b.riskScore - a.riskScore
      if (sortBy === 'mrr') return b.mrr - a.mrr
      if (sortBy === 'tenure') return a.tenure - b.tenure
      return 0
    })

  const getRiskColor = (score: number) => {
    if (score >= 80) return 'text-danger'
    if (score >= 60) return 'text-warning'
    return 'text-info'
  }

  const getRiskLabel = (score: number) => {
    if (score >= 80) return 'Critical'
    if (score >= 60) return 'High'
    return 'Moderate'
  }

  return (
    <div className="space-y-6">
      {/* Header Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-lg bg-danger-light">
              <AlertCircle size={20} className="text-danger" />
            </div>
            <span className="text-sm text-text-2">Accounts at Risk</span>
          </div>
          <div className="text-3xl font-bold">{fmtInt(totalAtRisk)}</div>
        </div>

        <div className="card">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-lg bg-danger-light">
              <DollarSign size={20} className="text-danger" />
            </div>
            <span className="text-sm text-text-2">MRR at Risk</span>
          </div>
          <div className="text-3xl font-bold text-danger">{fmtMoney(totalMrrAtRisk)}</div>
        </div>

        <div className="card">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-lg bg-warning-light">
              <TrendingDown size={20} className="text-warning" />
            </div>
            <span className="text-sm text-text-2">Avg Risk Score{!demoMode && state.backendReady ? ' (Top 100)' : ''}</span>
          </div>
          <div className="text-3xl font-bold">{avgRiskScore.toFixed(0)}%</div>
        </div>
      </div>

      {/* Filters and Search */}
      <div className="card">
        <div className="flex flex-col md:flex-row gap-4">
          {/* Search */}
          <div className="flex-1">
            <div className="relative">
              <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-3" />
              <input
                type="text"
                placeholder="Search customers..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10"
              />
            </div>
          </div>

          {/* Sort */}
          <div className="flex items-center gap-2">
            <ArrowUpDown size={18} className="text-text-3" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-surface border-border"
            >
              <option value="risk">Sort by Risk</option>
              <option value="mrr">Sort by Revenue</option>
              <option value="tenure">Sort by Tenure</option>
            </select>
          </div>

          {/* Filter */}
          <div className="flex items-center gap-2">
            <Filter size={18} className="text-text-3" />
            <select
              value={filterSegment}
              onChange={(e) => setFilterSegment(e.target.value)}
              className="bg-surface border-border"
            >
              <option value="all">All Segments</option>
              {segmentOptions.map((seg) => (
                <option key={seg} value={seg}>
                  {seg}
                </option>
              ))}
            </select>
          </div>

          {/* Export */}
          <button
            onClick={() => {
              const csv = [
                ['Customer', 'Risk Score', 'MRR', 'Segment', 'Days Until Churn'],
                ...filteredCustomers.map(c => [
                  c.name,
                  c.riskScore,
                  `$${c.mrr}`,
                  c.segment,
                  c.daysUntilChurn ?? 'N/A'
                ])
              ].map(row => row.join(',')).join('\n')

              const blob = new Blob([csv], { type: 'text/csv' })
              const url = URL.createObjectURL(blob)
              const a = document.createElement('a')
              a.href = url
              a.download = `at-risk-customers-${new Date().toISOString().split('T')[0]}.csv`
              a.click()
              URL.revokeObjectURL(url)
            }}
            className="btn btn-secondary whitespace-nowrap"
          >
            <Download size={16} />
            Export
          </button>
        </div>
      </div>

      {/* Customer List */}
      <div className="card">
        <div className="mb-4 pb-4 border-b border-border flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            {filteredCustomers.length} Customer{filteredCustomers.length !== 1 ? 's' : ''}
          </h2>
          {!demoMode && state.backendReady && totalAtRisk > customers.length && (
            <span className="text-xs text-text-3">
              Showing highest-risk {customers.length} of {fmtInt(totalAtRisk)} at-risk accounts
            </span>
          )}
        </div>

        {filteredCustomers.length === 0 ? (
          <div className="p-8 text-center text-sm text-text-2">
            No at-risk customers match the current filter.
          </div>
        ) : (
        <div className="space-y-3">
          {filteredCustomers.map((customer) => (
            <div
              key={customer.id}
              className="p-4 bg-elevated rounded-lg border border-border hover:border-border-hover transition-all cursor-pointer group"
              onClick={() => navigate(`/customers/${customer.id}`)}
            >
              <div className="flex items-start gap-4">
                {/* Risk Score */}
                <div className="flex flex-col items-center gap-1">
                  <div
                    className={`text-2xl font-bold ${getRiskColor(customer.riskScore)}`}
                  >
                    {customer.riskScore}%
                  </div>
                  <div className="text-xs text-text-3 uppercase">
                    {getRiskLabel(customer.riskScore)}
                  </div>
                </div>

                {/* Customer Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-4 mb-2">
                    <div>
                      <h3 className="font-semibold text-white mb-1">{customer.name}</h3>
                      <div className="flex items-center gap-3 text-sm text-text-2">
                        <span className="font-mono">{customer.id}</span>
                        <span>•</span>
                        <span className="badge badge-info">{customer.segment}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xl font-bold">{fmtMoney(customer.mrr)}</div>
                      <div className="text-xs text-text-3">per month</div>
                    </div>
                  </div>

                  {/* Details Grid */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-3 pt-3 border-t border-border/50">
                    <div>
                      <div className="text-xs text-text-3 mb-1">Tenure</div>
                      <div className="text-sm font-medium">{customer.tenure} months</div>
                    </div>
                    <div>
                      <div className="text-xs text-text-3 mb-1">Primary Risk</div>
                      <div className="text-sm font-medium">{customer.primaryReason}</div>
                    </div>
                    <div>
                      <div className="text-xs text-text-3 mb-1">{!demoMode && state.backendReady ? 'Contract / Plan' : 'Last Contact'}</div>
                      <div className="text-sm font-medium flex items-center gap-1">
                        <Calendar size={14} className="text-text-3" />
                        {customer.lastContact}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-text-3 mb-1">AI Recommendation</div>
                      <div className="text-sm font-medium text-info">
                        {customer.recommendation}
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 mt-3">
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={(e) => {
                        e.stopPropagation()
                        // Open email client with pre-filled template
                        const subject = encodeURIComponent(`Re: ${customer.name} - Account Check-in`)
                        const body = encodeURIComponent(
                          `Hi ${customer.name.split(' ')[0]},\n\n` +
                          `I wanted to reach out regarding your account. ` +
                          `Our AI has identified some opportunities to help you get more value from our service.\n\n` +
                          `${customer.recommendation}\n\n` +
                          `Would you be available for a quick call this week?\n\n` +
                          `Best regards`
                        )
                        window.location.href = `mailto:${customer.name.toLowerCase().replace(' ', '.')}@example.com?subject=${subject}&body=${body}`
                      }}
                    >
                      <Mail size={14} />
                      Contact Now
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={(e) => {
                        e.stopPropagation()
                        navigate(`/customers/${customer.id}`)
                      }}
                    >
                      View Details
                      <ArrowUpRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
        )}
      </div>
    </div>
  )
}
