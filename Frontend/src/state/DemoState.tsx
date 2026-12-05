import { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react'
import { DEMO_SCENARIOS } from '@/data/demoScenarios'

interface DemoState {
  currentDay: number
  demoMode: boolean
  startDate: string
}

interface DemoContextValue {
  currentDay: number
  demoMode: boolean
  advanceDay: () => void
  resetDemo: () => void
  toggleDemoMode: () => void
  getDemoTimestamp: (hoursOffset?: number) => string
  triggerAutoApproval: () => void
}

const DemoContext = createContext<DemoContextValue | null>(null)

export function useDemoState() {
  const ctx = useContext(DemoContext)
  if (!ctx) throw new Error('useDemoState must be used inside DemoStateProvider')
  return ctx
}

export function DemoStateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(() => {
    try {
      const stored = localStorage.getItem('demo-state')
      if (stored) return JSON.parse(stored)
    } catch {}
    return {
      currentDay: 1,
      demoMode: false,
      startDate: new Date('2026-12-01T09:00:00Z').toISOString(),
    }
  })

  useEffect(() => {
    localStorage.setItem('demo-state', JSON.stringify(state))
  }, [state])

  const advanceDay = useCallback(() => {
    setState((s) => ({ ...s, currentDay: s.currentDay + 1 }))
    window.dispatchEvent(new CustomEvent('demo-day-changed'))
  }, [])

  const resetDemo = useCallback(() => {
    setState({
      currentDay: 1,
      demoMode: true,
      startDate: new Date('2026-12-01T09:00:00Z').toISOString(),
    })
    localStorage.removeItem('demo-approvals')
    localStorage.removeItem('demo-recommendations')
    window.dispatchEvent(new CustomEvent('demo-reset'))
  }, [])

  const toggleDemoMode = useCallback(() => {
    setState((s) => {
      const newDemoMode = !s.demoMode

      // When turning demo mode ON, initialize clean state
      if (newDemoMode) {
        localStorage.removeItem('demo-approvals')
        localStorage.removeItem('demo-recommendations')
        window.dispatchEvent(new CustomEvent('demo-reset'))
        return {
          currentDay: 1,
          demoMode: true,
          startDate: new Date('2026-12-01T09:00:00Z').toISOString(),
        }
      }

      // When turning demo mode OFF, just toggle the flag
      return { ...s, demoMode: false }
    })
  }, [])

  const getDemoTimestamp = useCallback(
    (hoursOffset: number = 0): string => {
      const startDate = new Date(state.startDate)
      const daysOffset = state.currentDay - 1
      const timestamp = new Date(startDate)
      timestamp.setDate(timestamp.getDate() + daysOffset)
      timestamp.setHours(timestamp.getHours() + hoursOffset)
      return timestamp.toISOString()
    },
    [state]
  )

  const triggerAutoApproval = useCallback(() => {
    if (!state.demoMode) return

    // Get current day's auto-approve eligible recommendations from DEMO_SCENARIOS
    const dayRecs = DEMO_SCENARIOS.filter((r) => r.day === state.currentDay && r.autoApproveEligible)

    if (dayRecs.length === 0) {
      console.log('[Demo] No auto-approve eligible recommendation for Day', state.currentDay)
      return
    }

    // Check if already approved
    const demoApprovals = JSON.parse(localStorage.getItem('demo-approvals') || '[]')
    const approvedIds = demoApprovals.map((a: any) => a.recommendation_id)

    // Find first unapproved auto-approve eligible recommendation
    const candidate = dayRecs.find((r: any) => !approvedIds.includes(r.id))

    if (!candidate) {
      console.log('[Demo] All auto-approve eligible recommendations already approved for Day', state.currentDay)
      return
    }

    const demoTimestamp = getDemoTimestamp(2)

    demoApprovals.push({
      approval_id: `APR-AUTO-${candidate.id}`,
      recommendation_id: candidate.id,
      decision: 'approved',
      decided_by: 'System (Auto-Approved)',
      decided_at: demoTimestamp,
      approval_method: 'auto',
      ai_justification: candidate.reasoning,
      segment_label: candidate.segment,
      accounts: candidate.accounts,
      expected_saved: candidate.expectedSaved,
      estimated_impact: candidate.expectedSaved * candidate.avgMrr,
      created_at: demoTimestamp,
    })

    localStorage.setItem('demo-approvals', JSON.stringify(demoApprovals))
    window.dispatchEvent(new CustomEvent('demo-approval-added'))

    console.log('[Demo] Auto-approved:', candidate.id)
  }, [state, getDemoTimestamp])

  const value: DemoContextValue = {
    currentDay: state.currentDay,
    demoMode: state.demoMode,
    advanceDay,
    resetDemo,
    toggleDemoMode,
    getDemoTimestamp,
    triggerAutoApproval,
  }

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>
}
