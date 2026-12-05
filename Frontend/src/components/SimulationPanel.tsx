import { useEffect, useState } from 'react'
import {
  FastForward,
  Pause,
  Play,
  Presentation,
  RotateCcw,
  Sparkles,
  Square,
} from 'lucide-react'
import { useApp } from '@/state/AppState'
import { Button, Select, cx } from './ui'

interface SimulationStatus {
  scenario: string
  interval_seconds: number
  intensity: number
  target_segment: string
  speed_preset?: string
  presentation_mode?: boolean
  is_running: boolean
  watermark_timestamp: string | null
  event_count: number
  last_event_time: string | null
}

const SCENARIOS = [
  { value: 'normal', label: '1. Normal Business' },
  { value: 'churn_spike', label: '2. Churn Spike' },
  { value: 'payment_failure', label: '3. Payment Failure' },
  { value: 'feature_decline', label: '4. Feature Adoption Decline' },
  { value: 'support_overload', label: '5. Support Overload' },
  { value: 'customer_growth', label: '6. Customer Growth' },
  { value: 'retention_success', label: '7. Retention Success' },
]

const SPEEDS = [
  { value: 'slow', label: 'Slow' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'Fast' },
  { value: 'presentation', label: 'Demo' },
]

const API_BASE = (import.meta.env.VITE_API_BASE ?? (import.meta.env.DEV ? 'http://localhost:8000' : '')).replace(/\/$/, '')

export default function SimulationPanel({ collapsed = false }: { collapsed?: boolean }) {
  const { realtime, streamStatus, toast } = useApp()
  const [status, setStatus] = useState<SimulationStatus>({
    scenario: 'normal',
    interval_seconds: 2,
    intensity: 1.0,
    target_segment: 'all',
    speed_preset: 'normal',
    presentation_mode: false,
    is_running: true,
    watermark_timestamp: null,
    event_count: 0,
    last_event_time: null,
  })
  const [loadingAction, setLoadingAction] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(true)

  // Keep synced directly from 1s WebSocket stream!
  useEffect(() => {
    if (realtime) {
      setStatus((prev) => ({
        ...prev,
        scenario: realtime.simulation.scenario,
        interval_seconds: realtime.simulation.interval_seconds,
        intensity: realtime.simulation.intensity,
        target_segment: realtime.simulation.target_segment,
        speed_preset: realtime.simulation.speed_preset,
        presentation_mode: Boolean(realtime.simulation.presentation_mode),
        is_running: Boolean(realtime.simulation.is_running),
        watermark_timestamp: realtime.simulation.watermark_timestamp,
        event_count: realtime.kpis.total_events_emitted ?? prev.event_count,
        last_event_time: realtime.feed[0]?.timestamp ?? prev.last_event_time,
      }))
    }
  }, [realtime])

  const fetchStatus = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/simulation`)
      if (res.ok) {
        const data = await res.json()
        setStatus(data)
      }
    } catch {
      /* ignore offline */
    }
  }

  useEffect(() => {
    fetchStatus()
  }, [])

  const updateControl = async (updates: Partial<SimulationStatus>) => {
    try {
      setStatus((prev) => ({ ...prev, ...updates }))
      await fetch(`${API_BASE}/api/simulation/control`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      })
      fetchStatus()
    } catch {
      /* ignore */
    }
  }

  const handleSimulateNextDay = async () => {
    setLoadingAction('next_day')
    try {
      await fetch(`${API_BASE}/api/simulation/simulate-next-day`, { method: 'POST' })
      toast({ tone: 'info', title: 'Fast-forwarded 1 day', body: 'Agents queued to evaluate new customer state.' })
      fetchStatus()
    } catch {
      /* ignore */
    } finally {
      setLoadingAction(null)
    }
  }

  const handleReset = async () => {
    if (!window.confirm('Reset database and event stream to pristine baseline?')) return
    setLoadingAction('reset')
    try {
      await fetch(`${API_BASE}/api/simulation/reset`, { method: 'POST' })
      toast({ tone: 'success', title: 'Simulation reset', body: 'Restored baseline dataset and cleared live events.' })
      fetchStatus()
    } catch {
      /* ignore */
    } finally {
      setLoadingAction(null)
    }
  }

  const activeScenarioLabel = SCENARIOS.find((s) => s.value === status.scenario)?.label.replace(/^\d+\.\s*/, '') ?? status.scenario

  if (collapsed) {
    return (
      <div className="flex justify-center py-1">
        <button
          type="button"
          onClick={() => updateControl({ is_running: !status.is_running })}
          title={`Simulation: ${status.is_running ? 'Running' : 'Paused'} (${activeScenarioLabel})`}
          className={cx(
            'inline-flex size-8 items-center justify-center rounded-lg border transition-colors cursor-pointer',
            status.is_running
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
              : 'border-line bg-raised text-fg-2 hover:text-fg',
          )}
        >
          {status.is_running ? <Pause size={14} /> : <Play size={14} />}
        </button>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-line bg-surface/90 p-3 shadow-xs space-y-2.5">
      <div className="flex items-center justify-between pb-2 border-b border-line/60">
        <div className="flex items-center gap-1.5">
          <Sparkles size={13} className="text-accent" />
          <span className="text-xs font-semibold text-fg">Demo Control Center</span>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
        >
          {expanded ? 'Hide' : 'Show'}
        </button>
      </div>

      {/* Live Status Line */}
      <div className="flex items-center justify-between text-[11px] text-fg-2">
        <span className="flex items-center gap-1.5">
          <span
            className={cx(
              'size-2 rounded-full',
              status.is_running && streamStatus === 'connected'
                ? 'bg-emerald-400 animate-pulse'
                : status.is_running
                ? 'bg-amber-400'
                : 'bg-muted',
            )}
          />
          <strong className="text-fg">{status.is_running ? 'Live 1s' : 'Paused'}</strong>
        </span>
        <span className="font-mono text-[10px] text-fg-2">
          {realtime?.display_clock ?? '--:--:--'} · <strong className="text-fg">{status.event_count}</strong> evts
        </span>
      </div>

      {/* Active Scenario Badge */}
      <div className="rounded-lg bg-raised/70 border border-line/60 px-2 py-1 flex items-center justify-between text-[10px]">
        <span className="text-fg-2">Scenario:</span>
        <span className="font-semibold text-accent truncate max-w-[130px]">{activeScenarioLabel}</span>
      </div>

      {expanded && (
        <div className="space-y-2.5 pt-1 border-t border-line/60">
          {/* Scenario Selector */}
          <div>
            <label className="block text-[10px] font-medium text-fg-2 mb-1">Business Scenario</label>
            <Select
              label="Scenario"
              value={status.scenario}
              onChange={(val) => updateControl({ scenario: val })}
              options={SCENARIOS}
              className="w-full"
            />
          </div>

          {/* Speed Selector */}
          <div>
            <div className="flex items-center justify-between text-[10px] text-fg-2 mb-1">
              <span>Event Speed</span>
              <span className="text-fg font-semibold">{status.interval_seconds}s tick</span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {SPEEDS.map((sp) => {
                const active = status.speed_preset === sp.value
                return (
                  <button
                    key={sp.value}
                    type="button"
                    onClick={() =>
                      updateControl({
                        speed_preset: sp.value,
                        presentation_mode: sp.value === 'presentation',
                      })
                    }
                    className={cx(
                      'px-1 py-1 rounded text-[10px] font-semibold border transition-colors cursor-pointer',
                      active
                        ? 'bg-accent text-on-accent border-accent'
                        : 'bg-raised text-fg-2 border-line/60 hover:text-fg',
                    )}
                  >
                    {sp.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Presentation Mode Toggle */}
          <button
            type="button"
            onClick={() =>
              updateControl({
                presentation_mode: !status.presentation_mode,
                speed_preset: !status.presentation_mode ? 'presentation' : 'normal',
                is_running: true,
              })
            }
            className={cx(
              'w-full flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold border transition-all cursor-pointer',
              status.presentation_mode
                ? 'border-blue-500/50 bg-blue-500/20 text-blue-300'
                : 'border-line bg-raised text-fg-2 hover:text-fg',
            )}
          >
            <Presentation size={12} />
            <span>{status.presentation_mode ? 'Presentation Mode ON' : 'Presentation Mode'}</span>
          </button>
        </div>
      )}

      {/* Start / Pause / Stop / Next Day */}
      <div className="grid grid-cols-2 gap-1.5">
        <Button
          size="sm"
          variant={status.is_running ? 'secondary' : 'primary'}
          onClick={() => updateControl({ is_running: !status.is_running })}
          icon={status.is_running ? <Pause size={12} /> : <Play size={12} />}
          className="text-xs h-7.5"
        >
          {status.is_running ? 'Pause' : 'Resume'}
        </Button>

        <Button
          size="sm"
          variant="secondary"
          onClick={handleSimulateNextDay}
          disabled={loadingAction === 'next_day'}
          icon={<FastForward size={12} />}
          className="text-xs h-7.5"
        >
          {loadingAction === 'next_day' ? 'Simulating…' : 'Next Day'}
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => updateControl({ is_running: false })}
          icon={<Square size={11} />}
          className="text-[11px] h-7 text-fg-2"
        >
          Stop
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={handleReset}
          disabled={loadingAction === 'reset'}
          icon={<RotateCcw size={11} />}
          className="text-[11px] h-7 text-muted hover:text-risk-high"
        >
          {loadingAction === 'reset' ? 'Resetting…' : 'Reset'}
        </Button>
      </div>
    </div>
  )
}
