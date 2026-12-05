import { useState } from 'react'
import { Calendar, FastForward, RotateCcw, ChevronDown, Zap } from 'lucide-react'
import { useDemoState } from '@/state/DemoState'

export default function DemoControls() {
  const {
    currentDay,
    demoMode,
    advanceDay,
    resetDemo,
    toggleDemoMode,
    triggerAutoApproval,
  } = useDemoState()

  const [isExpanded, setIsExpanded] = useState(false)

  if (!demoMode) {
    return (
      <div className="fixed bottom-4 right-4 z-50">
        <button
          onClick={toggleDemoMode}
          className="btn btn-primary shadow-lg"
          title="Enable Demo Mode for Judges"
        >
          <Calendar size={16} />
          Start Demo
        </button>
      </div>
    )
  }

  return (
    <div className="fixed bottom-4 right-4 z-50">
      {!isExpanded ? (
        <button
          onClick={() => setIsExpanded(true)}
          className="card shadow-lg px-4 py-3 flex items-center gap-3 hover:bg-elevated transition-all cursor-pointer border-2 border-accent"
        >
          <Calendar size={20} className="text-accent" />
          <div>
            <div className="text-xs text-text-2">Demo Day</div>
            <div className="text-xl font-bold">{currentDay}</div>
          </div>
          <ChevronDown size={16} className="text-text-3" />
        </button>
      ) : (
        <div className="card shadow-xl border-2 border-accent" style={{ width: '320px' }}>
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-border">
            <div className="flex items-center gap-2">
              <Calendar size={20} className="text-accent" />
              <h3 className="font-semibold">Demo Controls</h3>
            </div>
            <button
              onClick={() => setIsExpanded(false)}
              className="text-text-3 hover:text-text"
            >
              <ChevronDown size={16} className="rotate-180" />
            </button>
          </div>

          <div className="mb-4 p-3 bg-accent/10 rounded-lg border border-accent/30">
            <div className="text-sm text-text-2 mb-1">Current Simulation Day</div>
            <div className="text-3xl font-bold text-accent">Day {currentDay}</div>
            <div className="text-xs text-text-3 mt-1">
              December {currentDay}, 2026
            </div>
          </div>

          <div className="space-y-2 mb-4">
            <button
              onClick={advanceDay}
              className="btn btn-primary w-full justify-center"
            >
              <FastForward size={16} />
              Advance to Day {currentDay + 1}
            </button>

            <button
              onClick={triggerAutoApproval}
              className="btn btn-secondary w-full justify-center"
            >
              <Zap size={16} />
              Trigger Auto-Approval
            </button>
          </div>

          <div className="pt-3 border-t border-border space-y-2">
            <button
              onClick={resetDemo}
              className="btn btn-ghost w-full justify-center text-warning"
            >
              <RotateCcw size={16} />
              Reset to Day 1
            </button>

            <button
              onClick={toggleDemoMode}
              className="btn btn-ghost w-full justify-center text-danger"
            >
              Exit Demo Mode
            </button>
          </div>

          <div className="mt-3 p-2 bg-info/10 rounded text-xs text-text-2">
            <strong>For Judges:</strong> Use these controls to simulate time progression
            and demonstrate the system's approval workflow.
          </div>
        </div>
      )}
    </div>
  )
}
