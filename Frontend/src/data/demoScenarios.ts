export interface DemoRecommendation {
  id: string
  day: number
  segment: string
  action: string
  accounts: number
  expectedSaved: number
  avgMrr: number
  costPerMonth: number
  confidence: number
  urgency: 'critical' | 'high' | 'medium'
  reasoning: string
  autoApproveEligible: boolean
}

export const DEMO_SCENARIOS: DemoRecommendation[] = [
  {
    id: 'DEMO-R-001',
    day: 1,
    segment: 'SMB Self-Serve',
    action: 'Send usage tip email: "Schedule your first report"',
    accounts: 142,
    expectedSaved: 12,
    avgMrr: 80,
    costPerMonth: 0,
    confidence: 92,
    urgency: 'high',
    reasoning: 'SMB accounts that schedule reports show 8.2% higher retention. This segment has seen 23% drop in report usage over 4 weeks. Zero-cost email campaign targets 142 at-risk accounts that have never scheduled a report (~$80 avg MRR).',
    autoApproveEligible: true,
  },
  {
    id: 'DEMO-R-002',
    day: 2,
    segment: 'Growth Teams',
    action: 'Offer 15% discount on annual plan upgrade',
    accounts: 68,
    expectedSaved: 18,
    avgMrr: 250,
    costPerMonth: 2550,
    confidence: 78,
    urgency: 'high',
    reasoning: 'Growth Teams on monthly billing show 34% higher churn. Annual contract customers retain 11.2% better. Discount cost ($2,550/mo across 68 accounts at $250 MRR) breaks even against $4,500/mo protected revenue.',
    autoApproveEligible: false,
  },
  {
    id: 'DEMO-R-003',
    day: 3,
    segment: 'Enterprise Admins',
    action: 'Proactive CS outreach for unused integrations',
    accounts: 24,
    expectedSaved: 16,
    avgMrr: 900,
    costPerMonth: 0,
    confidence: 94,
    urgency: 'critical',
    reasoning: 'Enterprise accounts with <2 integrations connected churn 2.8x faster. CSM outreach historically converts ~68% (16 of 24 accounts at $900 avg MRR) to connect Slack/API within 7 days with zero direct campaign cost.',
    autoApproveEligible: true,
  },
  {
    id: 'DEMO-R-004',
    day: 4,
    segment: 'Low-Engagement Starters',
    action: 'A/B test onboarding video vs text guide',
    accounts: 203,
    expectedSaved: 15,
    avgMrr: 100,
    costPerMonth: 450,
    confidence: 71,
    urgency: 'medium',
    reasoning: 'New accounts with incomplete onboarding churn 4.9 points higher. Testing video format across 203 accounts ($100 avg MRR) before full rollout. Moderate confidence due to untested format.',
    autoApproveEligible: false,
  },
  {
    id: 'DEMO-R-005',
    day: 5,
    segment: 'Power Users',
    action: 'Early access to new dashboard builder',
    accounts: 89,
    expectedSaved: 28,
    avgMrr: 310,
    costPerMonth: 3200,
    confidence: 85,
    urgency: 'high',
    reasoning: 'Power Users requesting advanced features risk churning to competitors. Beta access historically increases retention 7.3 points (~28 of 89 accounts at $310 avg MRR). High enablement cost requires manual review.',
    autoApproveEligible: false,
  },
]

export function generateDemoRecommendations(day: number): DemoRecommendation[] {
  return DEMO_SCENARIOS.filter((s) => s.day === day)
}

export function getAutoApproveCandidate(day: number): DemoRecommendation | null {
  const recs = generateDemoRecommendations(day)
  return recs.find((r) => r.autoApproveEligible) || null
}

// Initialize demo recommendations in localStorage
export function initializeDemoData() {
  if (!localStorage.getItem('demo-recommendations')) {
    localStorage.setItem('demo-recommendations', JSON.stringify(DEMO_SCENARIOS))
  }
}
