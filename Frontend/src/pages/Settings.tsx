import { useEffect, useState } from 'react'
import {
  Shield,
  Bell,
  Database,
  CheckCircle,
  AlertCircle,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useApp } from '@/state/AppState'

/**
 * SETTINGS PAGE
 * System configuration synced with backend SQLite settings
 */

export default function Settings() {
  const { state, setMode: persistMode, toast } = useApp()
  const [mode, setMode] = useState<'live' | 'dry-run'>(state.mode)
  const [autoApprove, setAutoApprove] = useState(false)
  const [emailNotifications, setEmailNotifications] = useState(true)
  const [riskThreshold, setRiskThreshold] = useState(60)
  const [mediumThreshold, setMediumThreshold] = useState(30)
  const [pipelineFrequency, setPipelineFrequency] = useState('daily-06')
  const [lastRefreshText, setLastRefreshText] = useState(state.lastRun.label)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    setMode(state.mode)
    setLastRefreshText(state.lastRun.label)
  }, [state.mode, state.lastRun.label])

  useEffect(() => {
    if (!state.backendReady) return
    let cancelled = false
    api.settings().then((s) => {
      if (cancelled) return
      setMode(s.mode === 'live' ? 'live' : 'dry-run')
      setRiskThreshold(s.thresholds?.high ?? 60)
      setMediumThreshold(s.thresholds?.medium ?? 30)
      setPipelineFrequency(s.schedule || 'daily-06')
    }).catch(() => {})
    return () => {
      cancelled = true
    }
  }, [state.backendReady])

  const handleSave = async () => {
    setSaving(true)
    try {
      if (state.backendReady) {
        if (mode !== state.mode) {
          await persistMode(mode)
        }
        await api.setThresholds({
          high: riskThreshold,
          medium: Math.min(mediumThreshold, riskThreshold - 10),
          window_days: 90,
        })
        await api.setSchedule(pipelineFrequency)
      }
      setSaved(true)
      toast({ tone: 'success', title: 'Settings saved' })
      setTimeout(() => setSaved(false), 3000)
    } catch {
      toast({ tone: 'error', title: 'Failed to save settings' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      {/* Execution Mode */}
      <div className="card">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 rounded-lg bg-warning-light">
            <Shield size={20} className="text-warning" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Execution Mode</h2>
            <p className="text-sm text-text-2">Control how actions are executed</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between p-4 bg-elevated rounded-lg">
            <div>
              <div className="font-medium mb-1">System Mode</div>
              <div className="text-sm text-text-2">
                {mode === 'live'
                  ? 'Actions are executed immediately when approved'
                  : 'Actions are simulated without affecting customers'}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setMode('dry-run')}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                  mode === 'dry-run'
                    ? 'bg-success text-white'
                    : 'bg-surface text-text-2 hover:bg-elevated'
                }`}
              >
                Dry Run
              </button>
              <button
                onClick={() => setMode('live')}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                  mode === 'live'
                    ? 'bg-danger text-white'
                    : 'bg-surface text-text-2 hover:bg-elevated'
                }`}
              >
                Live
              </button>
            </div>
          </div>

          {mode === 'live' && (
            <div className="p-4 bg-danger-light rounded-lg border border-danger/30">
              <div className="flex items-start gap-2">
                <AlertCircle size={18} className="text-danger mt-0.5" />
                <div className="text-sm text-text-2">
                  <span className="font-semibold text-white">Warning:</span> Live mode will execute
                  approved actions on real customer accounts. Emails and discounts will be sent immediately.
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between p-4 bg-elevated rounded-lg">
            <div>
              <div className="font-medium mb-1">Auto-Approve Low-Risk Actions</div>
              <div className="text-sm text-text-2">
                Automatically approve actions with confidence {'>'} 90% and cost {'<'} $500/month
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={autoApprove}
                onChange={(e) => setAutoApprove(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-surface rounded-full peer peer-checked:bg-accent transition-all peer-checked:after:translate-x-5 after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all"></div>
            </label>
          </div>
        </div>
      </div>

      {/* Notifications */}
      <div className="card">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 rounded-lg bg-info-light">
            <Bell size={20} className="text-info" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Notifications</h2>
            <p className="text-sm text-text-2">Configure alert preferences</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between p-4 bg-elevated rounded-lg">
            <div>
              <div className="font-medium mb-1">Email Notifications</div>
              <div className="text-sm text-text-2">
                Receive emails when new recommendations are available
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={emailNotifications}
                onChange={(e) => setEmailNotifications(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-surface rounded-full peer peer-checked:bg-accent transition-all peer-checked:after:translate-x-5 after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all"></div>
            </label>
          </div>
        </div>
      </div>

      {/* Risk Thresholds */}
      <div className="card">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 rounded-lg bg-danger-light">
            <AlertCircle size={20} className="text-danger" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Risk Thresholds</h2>
            <p className="text-sm text-text-2">Define when customers are flagged as at-risk</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="p-4 bg-elevated rounded-lg">
            <div className="flex items-center justify-between mb-3">
              <div className="font-medium">Churn Risk Threshold</div>
              <div className="text-2xl font-bold text-danger">{riskThreshold}%</div>
            </div>
            <input
              type="range"
              min="50"
              max="90"
              value={riskThreshold}
              onChange={(e) => setRiskThreshold(Number(e.target.value))}
              className="w-full h-2 bg-surface rounded-lg appearance-none cursor-pointer accent-danger"
            />
            <div className="flex justify-between text-xs text-text-3 mt-2">
              <span>50% (Low)</span>
              <span>90% (Critical)</span>
            </div>
            <div className="text-sm text-text-2 mt-3">
              Customers with churn probability above {riskThreshold}% will be flagged for intervention
            </div>
          </div>
        </div>
      </div>

      {/* Data Pipeline */}
      <div className="card">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 rounded-lg bg-success-light">
            <Database size={20} className="text-success" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Data Pipeline</h2>
            <p className="text-sm text-text-2">ML model refresh schedule</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between p-4 bg-elevated rounded-lg">
            <div>
              <div className="font-medium mb-1">Refresh Frequency</div>
              <div className="text-sm text-text-2">How often to re-run the AI analysis</div>
            </div>
            <select
              value={pipelineFrequency}
              onChange={(e) => setPipelineFrequency(e.target.value)}
              className="bg-surface border-border"
            >
              <option value="hourly">Every Hour</option>
              <option value="daily-06">Daily (6 AM)</option>
              <option value="weekly">Weekly (Monday)</option>
            </select>
          </div>

          <div className="p-3 bg-info-light rounded-lg border border-info/30">
            <div className="text-sm text-text-2">
              Last pipeline sync: <span className="font-medium text-white">{lastRefreshText}</span> • Schedule:{' '}
              <span className="font-medium text-white">
                {pipelineFrequency === 'hourly' ? 'Hourly' : pipelineFrequency === 'weekly' ? 'Weekly (Mon)' : 'Daily (6:00 AM)'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Save Button */}
      <div className="flex items-center justify-end gap-3">
        {saved && (
          <div className="flex items-center gap-2 text-success">
            <CheckCircle size={18} />
            <span className="text-sm font-medium">Settings saved successfully</span>
          </div>
        )}
        <button onClick={handleSave} disabled={saving} className="btn btn-primary">
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>
    </div>
  )
}
