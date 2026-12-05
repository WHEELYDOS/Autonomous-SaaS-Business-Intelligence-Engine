import { useState, useMemo, useEffect } from 'react'
import {
  CheckCircle,
  XCircle,
  Clock,
  TrendingUp,
  DollarSign,
  AlertCircle,
  Info,
} from 'lucide-react'
import { fmtInt, fmtMoney } from '@/lib/format'
import { useApp } from '@/state/AppState'
import { useDemoState } from '@/state/DemoState'
import { recommendations as mockRecommendations } from '@/data/mock'
import { generateDemoRecommendations } from '@/data/demoScenarios'

/**
 * RECOMMENDATIONS PAGE
 * AI-generated retention actions for management approval
 */

interface Recommendation {
  id: string
  segment: string
  action: string
  accounts: number
  expectedSaved: number
  protectedMrr: number
  costPerMonth: number
  confidence: number
  urgency: 'critical' | 'high' | 'medium'
  reasoning: string
  status: 'pending' | 'approved' | 'rejected'
}

export default function Recommendations() {
  const { approve, reject, state } = useApp()
  const { demoMode, currentDay, getDemoTimestamp } = useDemoState()
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [processingId, setProcessingId] = useState<string | null>(null)
  const [demoApprovals, setDemoApprovals] = useState<string[]>([])
  const [localApprovedIds, setLocalApprovedIds] = useState<string[]>([])

  useEffect(() => {
    const clearLocal = () => setLocalApprovedIds([])
    window.addEventListener('bi-server-restarted', clearLocal)
    return () => window.removeEventListener('bi-server-restarted', clearLocal)
  }, [])

  // Load demo approvals to filter out already approved
  useEffect(() => {
    if (!demoMode) {
      setDemoApprovals([])
      setLocalApprovedIds([])
      return
    }

    const loadApprovals = () => {
      try {
        const stored = localStorage.getItem('demo-approvals')
        if (stored) {
          const approvals = JSON.parse(stored)
          setDemoApprovals(approvals.map((a: any) => a.recommendation_id))
        } else {
          setDemoApprovals([])
        }
      } catch {
        setDemoApprovals([])
      }
    }

    loadApprovals()
    window.addEventListener('demo-approval-added', loadApprovals)
    window.addEventListener('demo-day-changed', loadApprovals)
    window.addEventListener('demo-reset', loadApprovals)

    return () => {
      window.removeEventListener('demo-approval-added', loadApprovals)
      window.removeEventListener('demo-day-changed', loadApprovals)
      window.removeEventListener('demo-reset', loadApprovals)
    }
  }, [demoMode])

  const recommendations: Recommendation[] = useMemo(() => {
    if (demoMode) {
      return generateDemoRecommendations(currentDay)
        .filter((demo) => !demoApprovals.includes(demo.id))
        .map((demo) => ({
          id: demo.id,
          segment: demo.segment,
          action: demo.action,
          accounts: demo.accounts,
          expectedSaved: demo.expectedSaved,
          protectedMrr: demo.expectedSaved * demo.avgMrr,
          costPerMonth: demo.costPerMonth,
          confidence: demo.confidence,
          urgency: demo.urgency,
          reasoning: demo.reasoning,
          status: 'pending' as const,
        }))
    }

    // Normal mode with live backend connected -> use real backend recommendations
    if (state.backendReady) {
      return state.backendRecs.map((r) => {
        const id = r.recommendation_id || r.id
        const liveState = state.recs[id]
        const segRisk = r.segment_risk as Record<string, any>
        const accounts = Number(r.accounts ?? segRisk?.segment_size ?? 0)
        const expectedSaved = Number(r.expected_saved ?? Math.round(Math.abs(r.estimated_impact || 0)))
        const protectedMrr = Number(r.mrr_retained || 0)
        const confidence = Math.round((r.confidence_score || 0) * 100)
        const rawUrgency = String(r.urgency || 'medium').toLowerCase()
        const urgency: 'critical' | 'high' | 'medium' =
          rawUrgency === 'critical' ? 'critical' : rawUrgency === 'high' ? 'high' : 'medium'

        return {
          id,
          segment: r.segment_label || 'Target Segment',
          action: `${r.action_type}: ${(r.action_parameters as Record<string, any>)?.channel || r.segment_label}`,
          accounts,
          expectedSaved,
          protectedMrr,
          costPerMonth: 0, // CS alerts / internal retention outreach have no direct campaign fee
          confidence,
          urgency,
          reasoning: r.justification || '',
          status: liveState?.status ?? (r.status === 'approved' ? 'approved' : r.status === 'rejected' ? 'rejected' : 'pending'),
        }
      })
    }

    // Offline fallback -> mock recommendations
    return mockRecommendations.map((rec) => {
      const liveState = state.recs[rec.id]
      const urgency: 'critical' | 'high' | 'medium' =
        rec.confidence === 'High' ? 'critical' : rec.confidence === 'Medium' ? 'high' : 'medium'
      const confidence = rec.confidence === 'High' ? 90 : rec.confidence === 'Medium' ? 75 : 55
      const expectedSaved = Math.round((rec.accounts * rec.lift) / 100)
      const costPerMonth =
        rec.type === 'UI guide' ? 0 :
        rec.type === 'Targeted email' ? 500 :
        rec.type === 'A/B test' ? 1200 : 2000

      return {
        id: rec.id,
        segment: rec.title,
        action: rec.verb,
        accounts: rec.accounts,
        expectedSaved,
        protectedMrr: rec.mrrRetained,
        costPerMonth,
        confidence,
        urgency,
        reasoning: rec.narrative,
        status: liveState?.status || 'pending',
      }
    })
  }, [state.recs, state.backendReady, state.backendRecs, demoMode, currentDay, demoApprovals])

  const pendingRecs = recommendations
    .filter((r) => r.status === 'pending')
    .filter((r) => !localApprovedIds.includes(r.id))
  const totalProtectedMrr = pendingRecs.reduce((sum, r) => sum + r.protectedMrr, 0)
  const totalCost = pendingRecs.reduce((sum, r) => sum + r.costPerMonth, 0)
  const netImpact = totalProtectedMrr - totalCost

  const handleApprove = async (id: string) => {
    setProcessingId(id)
    try {
      if (demoMode) {
        const demoTimestamp = getDemoTimestamp()
        const rec = recommendations.find((r) => r.id === id)
        const demoApprovalsData = JSON.parse(localStorage.getItem('demo-approvals') || '[]')

        const newApproval = {
          approval_id: `APR-${id}`,
          recommendation_id: id,
          decision: 'approved',
          decided_by: 'Demo Manager',
          decided_at: demoTimestamp,
          approval_method: 'manual',
          ai_justification: rec?.reasoning || '',
          segment_label: rec?.segment || '',
          accounts: rec?.accounts || 0,
          expected_saved: rec?.expectedSaved || 0,
          estimated_impact: rec?.protectedMrr || 0,
          created_at: demoTimestamp,
        }

        demoApprovalsData.push(newApproval)
        localStorage.setItem('demo-approvals', JSON.stringify(demoApprovalsData))
        window.dispatchEvent(new CustomEvent('demo-approval-added'))
        setDemoApprovals((prev) => [...prev, id])
      } else {
        await approve(id)
        setLocalApprovedIds((prev) => [...prev, id])
      }
    } catch (error) {
      console.error('Approval failed:', error)
    } finally {
      setProcessingId(null)
      setExpandedId(null)
    }
  }

  const handleReject = async (id: string) => {
    setProcessingId(id)
    try {
      if (demoMode) {
        const demoTimestamp = getDemoTimestamp()
        const rec = recommendations.find((r) => r.id === id)
        const demoApprovalsData = JSON.parse(localStorage.getItem('demo-approvals') || '[]')

        const newRejection = {
          approval_id: `APR-${id}`,
          recommendation_id: id,
          decision: 'rejected',
          decided_by: 'Demo Manager',
          decided_at: demoTimestamp,
          approval_method: 'manual',
          reject_reason: 'Declined by management',
          ai_justification: rec?.reasoning || '',
          segment_label: rec?.segment || '',
          accounts: rec?.accounts || 0,
          expected_saved: rec?.expectedSaved || 0,
          estimated_impact: rec?.protectedMrr || 0,
          created_at: demoTimestamp,
        }

        demoApprovalsData.push(newRejection)
        localStorage.setItem('demo-approvals', JSON.stringify(demoApprovalsData))
        window.dispatchEvent(new CustomEvent('demo-approval-added'))
        setDemoApprovals((prev) => [...prev, id])
      } else {
        await reject(id, 'Declined by management')
        setLocalApprovedIds((prev) => [...prev, id])
      }
    } catch (error) {
      console.error('Rejection failed:', error)
    } finally {
      setProcessingId(null)
      setExpandedId(null)
    }
  }

  const getUrgencyColor = (urgency: string) => {
    if (urgency === 'critical') return 'badge-danger'
    if (urgency === 'high') return 'badge-warning'
    return 'badge-info'
  }

  const getBreakEvenMonths = (cost: number, protectedMrr: number) => {
    if (cost <= 0 || protectedMrr <= 0) return '0'
    return (cost / protectedMrr).toFixed(1)
  }

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-lg bg-warning-light">
              <Clock size={20} className="text-warning" />
            </div>
            <span className="text-sm text-text-2">Pending Approval</span>
          </div>
          <div className="text-3xl font-bold">{pendingRecs.length}</div>
          <div className="text-sm text-text-2 mt-1">AI recommendations</div>
        </div>

        <div className="card">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-lg bg-success-light">
              <TrendingUp size={20} className="text-success" />
            </div>
            <span className="text-sm text-text-2">Protected Revenue</span>
          </div>
          <div className="text-3xl font-bold text-success">{fmtMoney(totalProtectedMrr)}</div>
          <div className="text-sm text-text-2 mt-1">If all approved</div>
        </div>

        <div className="card">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-lg bg-info-light">
              <DollarSign size={20} className="text-info" />
            </div>
            <span className="text-sm text-text-2">Net Impact</span>
          </div>
          <div className="text-3xl font-bold text-info">{fmtMoney(netImpact)}</div>
          <div className="text-sm text-text-2 mt-1">Revenue - cost</div>
        </div>
      </div>

      {/* Recommendations List */}
      <div className="space-y-4">
        {pendingRecs.length === 0 ? (
          <div className="card text-center py-12">
            <CheckCircle size={48} className="mx-auto mb-4 text-success" />
            <h3 className="text-lg font-semibold mb-2">All Caught Up!</h3>
            <p className="text-text-2">
              No pending recommendations. AI will notify you when new retention opportunities are identified.
            </p>
          </div>
        ) : (
          pendingRecs.map((rec) => {
            const isExpanded = expandedId === rec.id
            const isProcessing = processingId === rec.id
            const breakEven = getBreakEvenMonths(rec.costPerMonth, rec.protectedMrr)

            return (
              <div
                key={rec.id}
                className={`card ${
                  rec.urgency === 'critical' ? 'border-danger/50' : ''
                } transition-all`}
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="text-lg font-semibold">{rec.segment}</h3>
                      <span className={`badge ${getUrgencyColor(rec.urgency)} uppercase`}>
                        {rec.urgency}
                      </span>
                    </div>
                    <p className="text-text-2">{rec.action}</p>
                  </div>
                </div>

                {/* Key Metrics */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4 pb-4 border-b border-border">
                  <div>
                    <div className="text-xs text-text-3 mb-1">Accounts</div>
                    <div className="text-xl font-bold">{fmtInt(rec.accounts)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-text-3 mb-1">Expected Saved</div>
                    <div className="text-xl font-bold text-success">+{fmtInt(rec.expectedSaved)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-text-3 mb-1">Monthly Cost</div>
                    <div className="text-xl font-bold text-danger">
                      {rec.costPerMonth > 0 ? `-${fmtMoney(rec.costPerMonth)}` : fmtMoney(0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-text-3 mb-1">AI Confidence</div>
                    <div className="text-xl font-bold text-info">{rec.confidence}%</div>
                  </div>
                </div>

                {/* Break-even if applicable */}
                {rec.costPerMonth > 0 && rec.protectedMrr > 0 && (
                  <div className="mb-4 p-3 bg-info-light rounded-lg border border-info/30">
                    <div className="flex items-center gap-2 text-sm">
                      <Info size={16} className="text-info" />
                      <span className="text-text-2">
                        Break-even in <span className="font-bold text-white">{breakEven} months</span> if retention targets are met
                      </span>
                    </div>
                  </div>
                )}

                {/* Expandable Reasoning */}
                {isExpanded && (
                  <div className="mb-4 p-4 bg-elevated rounded-lg border border-border animate-slide-down">
                    <div className="flex items-start gap-2 mb-2">
                      <AlertCircle size={18} className="text-info mt-0.5" />
                      <h4 className="font-semibold">AI Reasoning</h4>
                    </div>
                    <p className="text-sm text-text-2 leading-relaxed">{rec.reasoning}</p>
                  </div>
                )}

                {/* Actions */}
                <div className="flex items-center justify-between gap-4">
                  <button
                    onClick={() => setExpandedId(isExpanded ? null : rec.id)}
                    className="btn btn-ghost"
                  >
                    {isExpanded ? 'Hide' : 'Show'} Details
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleReject(rec.id)}
                      disabled={isProcessing}
                      className="btn btn-secondary"
                    >
                      {isProcessing ? (
                        <>Processing...</>
                      ) : (
                        <>
                          <XCircle size={16} />
                          Reject
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => handleApprove(rec.id)}
                      disabled={isProcessing}
                      className="btn btn-primary"
                    >
                      {isProcessing ? (
                        <>Processing...</>
                      ) : (
                        <>
                          <CheckCircle size={16} />
                          Approve & Launch
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Info Box */}
      <div className="card bg-info-light border-info/30">
        <div className="flex items-start gap-3">
          <Info size={20} className="text-info mt-0.5" />
          <div>
            <h4 className="font-semibold mb-1">How AI Recommendations Work</h4>
            <p className="text-sm text-text-2">
              Our AI analyzes customer behavior using machine learning to identify churn risks and suggest
              proven retention strategies. Each recommendation is based on historical data and similar successful
              interventions. Confidence scores reflect model accuracy on past predictions.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
