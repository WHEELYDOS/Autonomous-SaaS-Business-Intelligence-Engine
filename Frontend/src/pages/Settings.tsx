import { useState } from 'react'
import { NavLink, useParams, Navigate } from 'react-router'
import {
  Bell,
  Eye,
  EyeOff,
  Gauge,
  Lock,
  Plug,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { approvers, integrations, thresholds } from '@/data/mock'
import { useApp } from '@/state/AppState'
import {
  Button,
  Card,
  CardHeader,
  Select,
  StatusPill,
  Switch,
  cx,
} from '@/components/ui'

const sections = [
  { id: 'approvals', label: 'Approval Guardrails', icon: ShieldCheck },
  { id: 'thresholds', label: 'Risk Thresholds', icon: Gauge },
  { id: 'integrations', label: 'Adapters & Endpoints', icon: Plug },
  { id: 'users', label: 'Operators & Roles', icon: Users },
  { id: 'notifications', label: 'Alert Channels', icon: Bell },
]

function Approvals() {
  const { toast } = useApp()
  const [roles, setRoles] = useState<Record<string, string>>({
    'UI guide': 'approver',
    'Targeted email': 'approver',
    'A/B test': 'approver',
    'Pricing change': 'admin',
  })

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm space-y-5">
      <div className="pb-3 border-b border-white/10">
        <h2 className="text-base font-bold text-white tracking-tight">Approval Policies & Guardrails</h2>
        <p className="text-xs text-[#8f9bc3] mt-0.5">Define mandatory sign-off requirements before the Action Agent executes live interventions.</p>
      </div>

      <div className="flex items-center gap-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
        <Lock size={18} className="text-emerald-400 shrink-0" />
        <div className="flex-1">
          <p className="text-xs font-bold text-white">Mandatory Human-in-the-Loop Safeguard</p>
          <p className="text-[11px] text-[#8f9bc3] mt-0.5">
            Always enforced. The Strategy Agent can recommend actions, but will never dispatch them autonomously without sign-off.
          </p>
        </div>
        <span className="text-xs font-semibold text-emerald-400">Locked On</span>
      </div>

      <div>
        <h3 className="text-xs font-bold text-white uppercase tracking-wider mb-2">Role Permissions by Action Type</h3>
        <ul className="rounded-xl border border-white/10 bg-[#121633] divide-y divide-white/5">
          {Object.entries(roles).map(([type, role]) => (
            <li key={type} className="flex items-center justify-between px-4 py-3 text-xs">
              <span className="font-semibold text-white">{type}</span>
              <Select
                label={`Approver role for ${type}`}
                value={role}
                onChange={(v) => {
                  setRoles((r) => ({ ...r, [type]: v }))
                  toast({ tone: 'success', title: 'Approval rule updated' })
                }}
                options={[
                  { value: 'approver', label: 'Any Approver' },
                  { value: 'admin', label: 'Administrator Only' },
                  { value: 'two', label: 'Dual Approvers' },
                ]}
              />
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function Thresholds() {
  const { toast } = useApp()
  const [high, setHigh] = useState(thresholds.high)
  const [med, setMed] = useState(thresholds.medium)
  const [win, setWin] = useState(thresholds.windowDays)
  const invalid = med >= high || med < 1 || high > 99

  const field = (label: string, value: number, set: (n: number) => void, suffix: string, hint: string) => (
    <div className="rounded-xl border border-white/10 bg-[#121633] p-4 space-y-1.5">
      <span className="text-xs font-bold text-white block">{label}</span>
      <span className="text-[11px] text-[#8f9bc3] block">{hint}</span>
      <div className="mt-2 flex items-center gap-2">
        <input
          type="number"
          value={value}
          onChange={(e) => set(Number(e.target.value))}
          className="h-8 w-24 rounded-lg border border-white/10 bg-[#161c3d] px-2.5 text-xs text-white focus:outline-none focus:border-blue-500 font-semibold"
        />
        <span className="text-xs text-[#8f9bc3]">{suffix}</span>
      </div>
    </div>
  )

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm space-y-5">
      <div className="pb-3 border-b border-white/10">
        <h2 className="text-base font-bold text-white tracking-tight">Risk Tier Cutoffs & Churn Horizon</h2>
        <p className="text-xs text-[#8f9bc3] mt-0.5">Parameters classifying customers into High, Medium, or Low cancellation risk.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {field('High Risk Tier Threshold', high, setHigh, '%', 'Probability at or above which account is tagged High Risk')}
        {field('Medium Risk Tier Threshold', med, setMed, '%', 'Probability at or above which account is tagged Medium Risk')}
        {field('Prediction Forecast Horizon', win, setWin, 'days', 'Forward-looking window used in hazard models')}
      </div>

      <div className="pt-3 border-t border-white/5 flex items-center justify-between">
        {invalid ? (
          <span className="text-xs text-rose-400">Medium cutoff must be lower than High cutoff (between 1 and 99).</span>
        ) : (
          <span className="text-xs text-[#8f9bc3]">Changes apply on subsequent ML pipeline iterations.</span>
        )}
        <Button
          variant="primary"
          size="sm"
          disabled={invalid}
          onClick={() => toast({ tone: 'success', title: 'Risk parameters saved' })}
        >
          Save Thresholds
        </Button>
      </div>
    </div>
  )
}

function Integrations() {
  const { toast } = useApp()
  const [items, setItems] = useState(integrations)
  const [revealed, setRevealed] = useState<string | null>(null)

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {items.map((it) => (
        <div key={it.name} className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-sm font-bold text-white">{it.name}</h3>
              <p className="text-[11px] text-[#8f9bc3]">{it.purpose}</p>
            </div>
            <StatusPill status="OK" label={it.status} />
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#121633] px-3 py-2 text-xs">
            <span className="flex-1 font-mono text-white/80 truncate">
              {revealed === it.name ? it.credential : `${it.credential.slice(0, 4)}••••${it.credential.slice(-4)}`}
            </span>
            <button
              type="button"
              onClick={() => setRevealed((r) => (r === it.name ? null : it.name))}
              className="text-[#8f9bc3] hover:text-white transition-colors cursor-pointer"
            >
              {revealed === it.name ? <EyeOff size={13} /> : <Eye size={13} />}
            </button>
          </div>

          <div className="flex items-center justify-between text-xs pt-2 border-t border-white/5">
            <span className="text-[#8f9bc3]">
              Target: <strong className="text-white">{it.live ? 'Live Cluster' : 'Mock Simulator'}</strong>
            </span>
            <div className="flex items-center gap-2 text-[#8f9bc3]">
              <span>Mock</span>
              <Switch
                checked={it.live}
                label={`${it.name}: live connection`}
                onChange={(v) => {
                  setItems((list) => list.map((x) => (x.name === it.name ? { ...x, live: v } : x)))
                  toast({ tone: 'info', title: `${it.name} switched to ${v ? 'Live' : 'Mock'}` })
                }}
              />
              <span>Live</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

function UsersRoles() {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm space-y-4">
      <div className="pb-3 border-b border-white/10 flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-white tracking-tight">Authorized Operators</h2>
          <p className="text-xs text-[#8f9bc3] mt-0.5">Personnel credentialed to approve retention interventions.</p>
        </div>
        <Button size="sm" variant="secondary">Invite Operator</Button>
      </div>

      <ul className="rounded-xl border border-white/10 bg-[#121633] divide-y divide-white/5">
        {approvers.map((u) => (
          <li key={u.name} className="flex items-center gap-3.5 px-4 py-3 text-xs">
            <div className="size-8 rounded-full bg-blue-600/30 text-blue-400 border border-blue-500/40 flex items-center justify-center font-bold">
              {u.initials}
            </div>
            <div className="flex-1">
              <span className="font-semibold text-white block">{u.name}</span>
              <span className="text-[#8f9bc3] text-[11px]">{u.title} &bull; {u.email}</span>
            </div>
            <span className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-white/80">
              {u.role}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Notifications() {
  const [prefs, setPrefs] = useState({
    emailPending: true,
    emailFailed: true,
    slackPending: false,
    slackFailed: true,
    digest: true,
  })
  const rows: [keyof typeof prefs, string, string][] = [
    ['emailPending', 'Email alert when new recommendations are formulated', 'Email'],
    ['emailFailed', 'Email alert when an action dispatch fails', 'Email'],
    ['slackPending', 'Post newly formulated interventions to #growth-alerts', 'Slack'],
    ['slackFailed', 'Post failed delivery events to #growth-alerts', 'Slack'],
    ['digest', 'Weekly executive retention digest delivered Mondays', 'Email'],
  ]

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#161c3d] p-6 shadow-sm space-y-4">
      <div className="pb-3 border-b border-white/10">
        <h2 className="text-base font-bold text-white tracking-tight">Notification Channels</h2>
        <p className="text-xs text-[#8f9bc3] mt-0.5">Configure alerting channels for approval requests and pipeline events.</p>
      </div>

      <ul className="rounded-xl border border-white/10 bg-[#121633] divide-y divide-white/5">
        {rows.map(([k, label, ch]) => (
          <li key={k} className="flex items-center justify-between px-4 py-3 text-xs">
            <div className="flex items-center gap-3">
              <span className="w-12 font-mono text-[10px] text-[#00e5ff] uppercase">{ch}</span>
              <span className="font-medium text-white">{label}</span>
            </div>
            <Switch
              checked={prefs[k]}
              label={label}
              onChange={(v) => setPrefs((p) => ({ ...p, [k]: v }))}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function SettingsPage() {
  const { section } = useParams()
  if (!section) return <Navigate to="/settings/approvals" replace />
  const current = sections.find((s) => s.id === section)
  if (!current) return <Navigate to="/settings/approvals" replace />

  return (
    <div className="col-span-12 space-y-6">
      <div className="pb-1">
        <h1 className="text-xl font-bold tracking-tight text-white">System Settings & Guardrails</h1>
        <p className="mt-1 text-xs text-[#8f9bc3]">
          Configure human-in-the-loop sign-off rules, risk thresholds, and alert endpoints.
        </p>
      </div>

      <div className="grid grid-cols-12 gap-6">
        <nav className="col-span-12 md:col-span-3 space-y-1" aria-label="Settings navigation">
          {sections.map((s) => {
            const Icon = s.icon
            return (
              <NavLink
                key={s.id}
                to={`/settings/${s.id}`}
                className={({ isActive }) =>
                  cx(
                    'flex h-10 items-center gap-3 rounded-xl px-3.5 text-xs font-semibold transition-all',
                    isActive
                      ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                      : 'text-[#8f9bc3] hover:bg-white/5 hover:text-white',
                  )
                }
              >
                <Icon size={16} />
                <span>{s.label}</span>
              </NavLink>
            )
          })}
        </nav>

        <div className="col-span-12 md:col-span-9">
          {section === 'approvals' && <Approvals />}
          {section === 'thresholds' && <Thresholds />}
          {section === 'integrations' && <Integrations />}
          {section === 'users' && <UsersRoles />}
          {section === 'notifications' && <Notifications />}
        </div>
      </div>
    </div>
  )
}
