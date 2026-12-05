import { DEMO_SCENARIOS, generateDemoRecommendations } from './demoScenarios'
import type { ApprovalHistoryRow } from '@/lib/api'

// Demo data for entire website simulation
// Day-by-day scenario that tells a coherent, mathematically consistent story

export interface DemoOverviewData {
  mrr: number
  atRisk: number
  mrrAtRisk: number
  churn90: number
  pendingRecommendations: number
  activeCampaigns: number
}

export interface DemoCustomer {
  id: string
  name: string
  riskScore: number
  mrr: number
  segment: string
  daysUntilChurn: number
  primaryReason: string
  lastContact: string
  recommendation: string
  tenure: number
}

export interface DemoAction {
  id: string
  time: string
  decidedAt: string
  recommendation: string
  recId: string
  type: string
  segment: string
  approvedBy: string
  status: 'Executed' | 'Running' | 'Queued'
  accounts: number
  expectedSaved: number
  costPerMonth: number
  mrrSaved: number
  retentionLift: number
  roi: number
  result?: string
}

// Demo customers at risk - changes as interventions take effect across Days 1-5
export const DEMO_CUSTOMERS_BY_DAY: Record<number, DemoCustomer[]> = {
  1: [
    {
      id: 'DEMO-C-001',
      name: 'TechCorp Solutions',
      riskScore: 85,
      mrr: 2500,
      segment: 'SMB Self-Serve',
      daysUntilChurn: 12,
      primaryReason: 'Low engagement',
      lastContact: '23 days ago',
      recommendation: 'Send usage tips email',
      tenure: 8,
    },
    {
      id: 'DEMO-C-002',
      name: 'DataFlow Inc',
      riskScore: 78,
      mrr: 4200,
      segment: 'Growth Teams',
      daysUntilChurn: 28,
      primaryReason: 'Price sensitivity',
      lastContact: '45 days ago',
      recommendation: 'Offer annual discount',
      tenure: 14,
    },
    {
      id: 'DEMO-C-003',
      name: 'CloudMetrics LLC',
      riskScore: 92,
      mrr: 5400,
      segment: 'Enterprise',
      daysUntilChurn: 8,
      primaryReason: 'Support ticket unresolved',
      lastContact: '2 days ago',
      recommendation: 'CS proactive outreach',
      tenure: 24,
    },
    {
      id: 'DEMO-C-004',
      name: 'Northstar Retail',
      riskScore: 74,
      mrr: 1900,
      segment: 'SMB Self-Serve',
      daysUntilChurn: 22,
      primaryReason: 'Never scheduled a report',
      lastContact: '19 days ago',
      recommendation: 'Send usage tips email',
      tenure: 6,
    },
    {
      id: 'DEMO-C-005',
      name: 'Beacon Logistics',
      riskScore: 69,
      mrr: 3200,
      segment: 'Growth Teams',
      daysUntilChurn: 31,
      primaryReason: 'Month-to-month billing friction',
      lastContact: '15 days ago',
      recommendation: 'Offer annual discount',
      tenure: 11,
    },
  ],
  2: [
    // TechCorp stabilized after Day 1 intervention
    {
      id: 'DEMO-C-002',
      name: 'DataFlow Inc',
      riskScore: 76,
      mrr: 4200,
      segment: 'Growth Teams',
      daysUntilChurn: 27,
      primaryReason: 'Price sensitivity',
      lastContact: '46 days ago',
      recommendation: 'Offer annual discount',
      tenure: 14,
    },
    {
      id: 'DEMO-C-003',
      name: 'CloudMetrics LLC',
      riskScore: 88,
      mrr: 5400,
      segment: 'Enterprise',
      daysUntilChurn: 9,
      primaryReason: 'Support ticket unresolved',
      lastContact: '3 days ago',
      recommendation: 'CS proactive outreach',
      tenure: 24,
    },
    {
      id: 'DEMO-C-004',
      name: 'Northstar Retail',
      riskScore: 68,
      mrr: 1900,
      segment: 'SMB Self-Serve',
      daysUntilChurn: 26,
      primaryReason: 'Never scheduled a report',
      lastContact: '4 days ago',
      recommendation: 'Send usage tips email',
      tenure: 6,
    },
    {
      id: 'DEMO-C-005',
      name: 'Beacon Logistics',
      riskScore: 66,
      mrr: 3200,
      segment: 'Growth Teams',
      daysUntilChurn: 33,
      primaryReason: 'Month-to-month billing friction',
      lastContact: '16 days ago',
      recommendation: 'Offer annual discount',
      tenure: 11,
    },
  ],
  3: [
    // Northstar Retail stabilized; CloudMetrics moving into outreach
    {
      id: 'DEMO-C-002',
      name: 'DataFlow Inc',
      riskScore: 73,
      mrr: 4200,
      segment: 'Growth Teams',
      daysUntilChurn: 28,
      primaryReason: 'Price sensitivity',
      lastContact: '12 days ago',
      recommendation: 'Offer annual discount',
      tenure: 14,
    },
    {
      id: 'DEMO-C-005',
      name: 'Beacon Logistics',
      riskScore: 64,
      mrr: 3200,
      segment: 'Growth Teams',
      daysUntilChurn: 35,
      primaryReason: 'Month-to-month billing friction',
      lastContact: '5 days ago',
      recommendation: 'Offer annual discount',
      tenure: 11,
    },
  ],
  4: [
    {
      id: 'DEMO-C-002',
      name: 'DataFlow Inc',
      riskScore: 69,
      mrr: 4200,
      segment: 'Growth Teams',
      daysUntilChurn: 31,
      primaryReason: 'Price sensitivity',
      lastContact: '6 days ago',
      recommendation: 'Offer annual discount',
      tenure: 14,
    },
  ],
  5: [
    // All high-risk priority accounts stabilized
  ],
}

const BASE_DEMO_MRR_BY_DAY: Record<number, number> = {
  1: 245000,
  2: 246200,
  3: 248400,
  4: 251000,
  5: 253800,
}

const BASE_DEMO_CHURN_90_BY_DAY: Record<number, number> = {
  1: 11.8,
  2: 10.6,
  3: 9.4,
  4: 8.2,
  5: 7.1,
}

export function getDemoApprovalsRaw(): any[] {
  try {
    return JSON.parse(localStorage.getItem('demo-approvals') || '[]')
  } catch {
    return []
  }
}

export function getDemoPendingRecommendations(currentDay: number) {
  const decidedIds = new Set(getDemoApprovalsRaw().map((a: any) => a.recommendation_id))
  return generateDemoRecommendations(currentDay).filter((r) => !decidedIds.has(r.id))
}

export function getDemoOverview(currentDay: number): DemoOverviewData {
  const clampedDay = Math.max(1, Math.min(5, currentDay))
  const customers = DEMO_CUSTOMERS_BY_DAY[clampedDay] || []
  const atRisk = customers.length
  const mrrAtRisk = customers.reduce((sum, c) => sum + c.mrr, 0)
  const actions = getDemoActions(currentDay)
  const pending = getDemoPendingRecommendations(currentDay)

  return {
    mrr: BASE_DEMO_MRR_BY_DAY[clampedDay] ?? 245000,
    atRisk,
    mrrAtRisk,
    churn90: BASE_DEMO_CHURN_90_BY_DAY[clampedDay] ?? 7.1,
    pendingRecommendations: pending.length,
    activeCampaigns: actions.length,
  }
}

export const DEMO_OVERVIEW_BY_DAY: Record<number, DemoOverviewData> = {
  1: { mrr: 245000, atRisk: DEMO_CUSTOMERS_BY_DAY[1].length, mrrAtRisk: DEMO_CUSTOMERS_BY_DAY[1].reduce((s, c) => s + c.mrr, 0), churn90: 11.8, pendingRecommendations: 1, activeCampaigns: 0 },
  2: { mrr: 246200, atRisk: DEMO_CUSTOMERS_BY_DAY[2].length, mrrAtRisk: DEMO_CUSTOMERS_BY_DAY[2].reduce((s, c) => s + c.mrr, 0), churn90: 10.6, pendingRecommendations: 1, activeCampaigns: 1 },
  3: { mrr: 248400, atRisk: DEMO_CUSTOMERS_BY_DAY[3].length, mrrAtRisk: DEMO_CUSTOMERS_BY_DAY[3].reduce((s, c) => s + c.mrr, 0), churn90: 9.4, pendingRecommendations: 1, activeCampaigns: 2 },
  4: { mrr: 251000, atRisk: DEMO_CUSTOMERS_BY_DAY[4].length, mrrAtRisk: DEMO_CUSTOMERS_BY_DAY[4].reduce((s, c) => s + c.mrr, 0), churn90: 8.2, pendingRecommendations: 1, activeCampaigns: 2 },
  5: { mrr: 253800, atRisk: DEMO_CUSTOMERS_BY_DAY[5].length, mrrAtRisk: DEMO_CUSTOMERS_BY_DAY[5].reduce((s, c) => s + c.mrr, 0), churn90: 7.1, pendingRecommendations: 1, activeCampaigns: 3 },
}

// Demo actions log - shows what happened after approvals
export function getDemoActions(currentDay: number): DemoAction[] {
  const actions: DemoAction[] = []
  const approvals = getDemoApprovalsRaw()

  for (const approval of approvals) {
    if (approval.decision !== 'approved') continue

    const scenario = DEMO_SCENARIOS.find((s) => s.id === approval.recommendation_id)
    const approvalDay = getDayFromTimestamp(approval.decided_at)
    const daysSinceApproval = Math.max(0, currentDay - approvalDay)

    const accounts = Number(approval.accounts ?? scenario?.accounts ?? 0)
    const expectedSaved = Number(approval.expected_saved ?? scenario?.expectedSaved ?? 0)
    const avgMrr = Number(scenario?.avgMrr ?? 100)
    const costPerMonth = Number(scenario?.costPerMonth ?? 0)
    const fullMrrSaved = expectedSaved * avgMrr

    let status: 'Queued' | 'Running' | 'Executed' = 'Queued'
    let mrrSaved = 0
    let retentionLift = 0
    let result: string

    if (daysSinceApproval >= 2) {
      status = 'Executed'
      mrrSaved = fullMrrSaved
      retentionLift = accounts > 0 ? Number(((expectedSaved / accounts) * 100).toFixed(1)) : 0
      result = `Completed for ${accounts} accounts · +$${mrrSaved.toLocaleString('en-US')}/mo saved`
    } else if (daysSinceApproval >= 1) {
      status = 'Running'
      mrrSaved = Math.round(fullMrrSaved * 0.45)
      retentionLift = accounts > 0 ? Number((((expectedSaved * 0.45) / accounts) * 100).toFixed(1)) : 0
      result = `Executing across ${accounts} accounts`
    } else {
      status = 'Queued'
      result = `Queued for ${accounts} accounts`
    }

    const roi = costPerMonth > 0
      ? Math.round(((mrrSaved - costPerMonth) / costPerMonth) * 100)
      : (mrrSaved > 0 ? 100 : 0)

    actions.push({
      id: approval.approval_id,
      time: `Day ${approvalDay}`,
      decidedAt: approval.decided_at,
      recommendation: scenario?.action || approval.segment_label || 'Retention Action',
      recId: approval.recommendation_id,
      type: approval.approval_method === 'auto' ? 'Auto-approved' : 'Targeted outreach',
      segment: approval.segment_label || scenario?.segment || 'Unknown',
      approvedBy: approval.decided_by,
      status,
      accounts,
      expectedSaved,
      costPerMonth,
      mrrSaved,
      retentionLift,
      roi,
      result,
    })
  }

  return actions.sort((a, b) => b.decidedAt.localeCompare(a.decidedAt))
}

export function getDemoApprovalHistory(): ApprovalHistoryRow[] {
  const approvals = getDemoApprovalsRaw()
  return approvals
    .map((a: any) => ({
      approval_id: a.approval_id,
      recommendation_id: a.recommendation_id,
      decision: a.decision,
      decided_by: a.decided_by,
      decided_at: a.decided_at,
      reject_reason: a.reject_reason ?? null,
      approval_method: a.approval_method ?? 'manual',
      ai_justification: a.ai_justification ?? '',
      segment_label: a.segment_label ?? '',
      segment_id: null,
      estimated_impact: Number(a.estimated_impact ?? 0),
      action_status: a.decision === 'approved' ? 'queued' : null,
      action_result: null,
    }))
    .sort((a, b) => b.decided_at.localeCompare(a.decided_at))
}

function getDayFromTimestamp(isoString: string): number {
  const date = new Date(isoString)
  const startDate = new Date('2026-12-01T09:00:00Z')
  const diffMs = date.getTime() - startDate.getTime()
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))
  return Math.max(1, diffDays + 1)
}

// Demo pipeline status
export interface DemoPipelineStatus {
  agentName: string
  status: 'running' | 'completed' | 'idle'
  lastRun: string
  recordsProcessed: number
  duration: string
}

export function getDemoPipelineStatus(currentDay: number): DemoPipelineStatus[] {
  const day = Math.max(1, currentDay)
  return [
    {
      agentName: 'Clustering Agent',
      status: day === 1 ? 'running' : 'completed',
      lastRun: `Day ${day}`,
      recordsProcessed: 2450,
      duration: '1.2s',
    },
    {
      agentName: 'Survival Agent',
      status: day <= 2 ? 'running' : 'completed',
      lastRun: `Day ${day}`,
      recordsProcessed: 2450,
      duration: '2.4s',
    },
    {
      agentName: 'Causal Agent',
      status: day <= 3 ? 'running' : 'completed',
      lastRun: `Day ${day}`,
      recordsProcessed: 2450,
      duration: '3.1s',
    },
    {
      agentName: 'Strategy Agent',
      status: day <= 4 ? 'running' : 'completed',
      lastRun: `Day ${day}`,
      recordsProcessed: DEMO_CUSTOMERS_BY_DAY[Math.min(day, 5)]?.length ?? 0,
      duration: '8.7s',
    },
    {
      agentName: 'Action Agent',
      status: getDemoActions(day).length > 0 ? 'running' : 'idle',
      lastRun: `Day ${day}`,
      recordsProcessed: getDemoActions(day).length,
      duration: '0.3s',
    },
  ]
}
