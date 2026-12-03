import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import {
  Activity,
  AlertTriangle,
  BarChart2,
  Bell,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Database,
  DollarSign,
  Download,
  FileText,
  Flame,
  Globe,
  HelpCircle,
  Home,
  LayoutDashboard,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  RefreshCw,
  Search,
  Settings,
  Sheet,
  ShieldAlert,
  ShieldCheck,
  Sun,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react'
import { segments } from '@/data/mock'
import { currentUser } from '@/data/mock'
import { useApp } from '@/state/AppState'
import { Modal } from '@/components/Overlay'
import ToastStack from '@/components/ToastStack'
import BackendStatus from '@/components/BackendStatus'
import SimulationPanel from '@/components/SimulationPanel'
import { Banner, Button, Popover, Select, cx } from '@/components/ui'

interface NavItem {
  to: string
  label: string
  icon: typeof LayoutDashboard
  end?: boolean
  badge?: boolean
  description?: string
}

// Navbar items strictly aligned with the Autonomous BI Engine's real data & agents
const mainNavItems: NavItem[] = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true, description: 'Executive retention & KPI summary' },
  { to: '/churn-risk', label: 'Churn Risk', icon: ShieldAlert, description: 'Cox PH survival modeling & at-risk tiers' },
  { to: '/segments', label: 'Customer Segments', icon: Users, description: 'DBSCAN behavioral user clusters' },
  { to: '/feature-impact', label: 'Feature Impact', icon: BarChart2, description: 'Causal ML (DoubleML) drivers' },
  { to: '/recommendations', label: 'Recommendations', icon: ClipboardCheck, badge: true, description: 'Strategy Agent retention proposals' },
  { to: '/actions', label: 'Actions & Audit', icon: Zap, description: 'Action Agent execution log & safeguards' },
  { to: '/pipeline', label: 'Data Pipeline', icon: Database, description: 'ML Ops & agent telemetry' },
]

const bottomNavItems: NavItem[] = [
  { to: '/settings', label: 'Settings', icon: Settings, description: 'Guardrails & risk thresholds' },
]

const titles: [string, string][] = [
  ['/segments', 'Customer Segments'],
  ['/churn-risk', 'Churn Risk Modeling'],
  ['/feature-impact', 'Causal Feature Impact'],
  ['/recommendations', 'Action Recommendations'],
  ['/actions', 'Actions & Audit Log'],
  ['/pipeline', 'Data Pipeline & ML Ops'],
  ['/settings', 'System Settings & Guardrails'],
  ['/accounts', 'Customer Detail View'],
]

export default function AppShell() {
  const { state, pendingIds, refresh, setMode, setSegment, setTheme, toast } = useApp()
  const location = useLocation()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('bi-sidebar') === 'collapsed'
    } catch {
      return false
    }
  })
  const [confirmLive, setConfirmLive] = useState(false)
  const [range, setRange] = useState('90')
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    try {
      localStorage.setItem('bi-sidebar', collapsed ? 'collapsed' : 'open')
    } catch {
      /* ignore */
    }
  }, [collapsed])

  useEffect(() => {
    document.getElementById('main')?.scrollTo({ top: 0 })
  }, [location.pathname])

  const title = location.pathname === '/' ? 'Overview' : (titles.find(([p]) => location.pathname.startsWith(p))?.[1] ?? 'Dashboard')
  const pending = pendingIds.length
  const live = state.mode === 'live'

  useEffect(() => {
    document.title = `${title} · Autonomous SaaS BI Engine`
  }, [title])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (!searchQuery.trim()) return
    const q = searchQuery.trim()
    // If it looks like a customer ID (e.g. 7590-VHVEG)
    if (q.includes('-') || q.length >= 4) {
      navigate(`/accounts/${q}`)
    } else {
      toast({
        tone: 'info',
        title: 'Customer Search',
        body: `Searching records for "${q}"...`,
      })
    }
  }

  return (
    <div className="flex h-screen overflow-hidden bg-canvas text-fg">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[70] focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-on-accent">
        Skip to content
      </a>

      {/* Modern Sleek SaaS Sidebar Aligned to Real Project Data */}
      <aside className={cx('flex shrink-0 flex-col border-r border-line/60 bg-[#121633] transition-[width] duration-200 z-40', collapsed ? 'w-[74px]' : 'w-[250px]')} aria-label="Primary">
        {/* Brand Header */}
        <div className={cx('flex h-16 items-center border-b border-line/50', collapsed ? 'justify-center' : 'justify-between px-5')}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-blue-500 text-white shadow-md shadow-purple-600/20">
              <Activity size={18} strokeWidth={2.5} />
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <span className="block text-sm font-bold tracking-tight text-white leading-tight">RetainIQ</span>
                <span className="block text-[11px] font-medium text-[#8f9bc3]">SaaS BI Engine</span>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="p-1 rounded-lg text-[#8f9bc3] hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
              title="Collapse sidebar"
            >
              <ChevronLeft size={16} />
            </button>
          )}
        </div>

        {/* Real Data Nav Menu */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {!collapsed && (
            <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#5e6b94]">
              Intelligence Platform
            </p>
          )}
          {mainNavItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.label}
                to={item.to}
                end={item.end}
                title={collapsed ? `${item.label} — ${item.description}` : undefined}
                className={({ isActive }) =>
                  cx(
                    'group relative flex h-10 items-center gap-3 rounded-xl text-sm font-medium transition-all duration-150',
                    collapsed ? 'justify-center' : 'px-3.5',
                    isActive
                      ? 'bg-blue-600 text-white font-semibold shadow-md shadow-blue-600/30'
                      : 'text-[#8f9bc3] hover:bg-white/[0.06] hover:text-white',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon size={18} strokeWidth={isActive ? 2.3 : 1.9} aria-hidden className={isActive ? 'text-white' : 'text-[#8f9bc3] group-hover:text-white transition-colors'} />
                    {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                    {item.badge && pending > 0 && (
                      <span
                        className={cx(
                          'num inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-xs font-bold text-white shadow-xs',
                          collapsed && 'absolute -top-1 right-1 h-4 min-w-4 px-1 text-[10px]',
                        )}
                        title={`${pending} pending approval`}
                      >
                        {pending}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            )
          })}

          <div className="my-3 border-t border-line/40 pt-2">
            {!collapsed && (
              <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#5e6b94]">
                Administration
              </p>
            )}
            {bottomNavItems.map((item) => {
              const Icon = item.icon
              return (
                <NavLink
                  key={item.label}
                  to={item.to}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    cx(
                      'group relative flex h-10 items-center gap-3 rounded-xl text-sm font-medium transition-all duration-150',
                      collapsed ? 'justify-center' : 'px-3.5',
                      isActive
                        ? 'bg-blue-600 text-white font-semibold shadow-md shadow-blue-600/30'
                        : 'text-[#8f9bc3] hover:bg-white/[0.06] hover:text-white',
                    )
                  }
                >
                  <Icon size={18} strokeWidth={1.9} aria-hidden className="text-[#8f9bc3] group-hover:text-white transition-colors" />
                  {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                </NavLink>
              )
            })}
          </div>
        </nav>

        {/* Footer with Simulation Controls & Expand Toggle */}
        <div className="border-t border-line/50 p-3 space-y-2">
          <SimulationPanel collapsed={collapsed} />

          {collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              className="flex h-8 w-full items-center justify-center rounded-lg text-xs text-[#8f9bc3] hover:bg-white/5 hover:text-white transition-colors"
            >
              <PanelLeftOpen size={16} aria-hidden />
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col bg-canvas">
        <BackendStatus />

        {/* Modern SaaS Header Navbar */}
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-line/60 bg-[#121633]/80 backdrop-blur-xl px-8 sticky top-0 z-30">
          {/* Breadcrumb: RetainIQ > [Current Page] */}
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#8f9bc3] font-medium">Dashboard</span>
            <ChevronRight size={13} className="text-[#5e6b94]" />
            <span className="text-white font-semibold">{title}</span>
            <span className="hidden sm:inline-flex items-center gap-1.5 ml-2 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-400 border border-emerald-500/20">
              <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Engine Online
            </span>
          </div>

          {/* Centered Search Bar with ⌘K Badge */}
          <form onSubmit={handleSearch} className="hidden md:flex flex-1 max-w-md mx-6">
            <div className="relative w-full flex items-center">
              <Search size={14} className="absolute left-3.5 text-[#8f9bc3]" />
              <input
                type="text"
                placeholder="Search account ID (e.g. 7590-VHVEG)... (⌘K)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 pl-9 pr-12 text-xs rounded-xl border border-white/10 bg-[#171d40]/90 text-white placeholder:text-[#5e6b94] focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all"
              />
              <kbd className="absolute right-3 px-1.5 py-0.5 text-[10px] font-mono text-[#8f9bc3] bg-[#222a57] border border-white/10 rounded-md pointer-events-none">
                ⌘K
              </kbd>
            </div>
          </form>

          {/* Right Icons: Mode Switcher, Theme, Notifications & User Avatar */}
          <div className="flex items-center gap-3">
            {/* Mode Indicator */}
            <button
              type="button"
              onClick={() => (live ? void setMode('dry-run') : setConfirmLive(true))}
              title="Click to toggle between Dry-run and Live execution"
              className={cx(
                'hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors',
                live
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-400'
                  : 'border-white/10 bg-[#1e254e] text-[#8f9bc3] hover:text-white',
              )}
            >
              {live ? <ShieldAlert size={12} className="text-rose-400" /> : <ShieldCheck size={12} className="text-emerald-400" />}
              <span>{live ? 'Live Armed' : 'Dry-run'}</span>
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={() => setTheme(state.theme === 'dark' ? 'light' : 'dark')}
              className="p-2 rounded-xl text-[#8f9bc3] hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
              title="Toggle theme"
            >
              {state.theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            {/* Notification Bell */}
            <button
              type="button"
              onClick={() => navigate('/recommendations')}
              className="p-2 rounded-xl text-[#8f9bc3] hover:text-white hover:bg-white/5 transition-colors relative cursor-pointer"
              title={`${pendingIds.length} pending actions require review`}
            >
              <Bell size={17} />
              {pendingIds.length > 0 && (
                <span className="absolute top-1.5 right-1.5 size-4 rounded-full bg-rose-500 text-[10px] font-bold text-white flex items-center justify-center ring-2 ring-[#121633]">
                  {pendingIds.length}
                </span>
              )}
            </button>

            {/* Profile Avatar */}
            <Popover
              width={220}
              align="right"
              trigger={({ open, toggle, id }) => (
                <button
                  type="button"
                  onClick={toggle}
                  aria-expanded={open}
                  aria-controls={open ? id : undefined}
                  className="flex items-center gap-2 pl-2 border-l border-white/10 cursor-pointer"
                >
                  <div className="size-9 rounded-full ring-2 ring-blue-500/30 overflow-hidden bg-gradient-to-br from-amber-400 via-orange-400 to-rose-400 flex items-center justify-center text-white text-xs font-bold shadow-xs">
                    <span>{currentUser.initials}</span>
                  </div>
                </button>
              )}
            >
              <div className="space-y-2 p-1">
                <p className="text-xs font-semibold text-fg">{currentUser.name}</p>
                <p className="text-[11px] text-fg-2">{currentUser.title}</p>
                <div className="pt-2 border-t border-line/60">
                  <button
                    type="button"
                    onClick={() => navigate('/settings')}
                    className="w-full text-left text-xs py-1 text-fg-2 hover:text-fg"
                  >
                    System Settings
                  </button>
                </div>
              </div>
            </Popover>
          </div>
        </header>

        {/* Content Body */}
        <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto outline-none">
          {live && (
            <div className="px-8 pt-5">
              <Banner tone="info" title="Live mode is active.">
                Approved actions will trigger real workflows and notifications to customers.
              </Banner>
            </div>
          )}
          <div className="mx-auto max-w-[1600px] px-8 py-7">
            <div className="grid grid-cols-12 gap-6">
              <Outlet />
            </div>
          </div>
        </main>
      </div>

      {/* Confirmation Modal */}
      <Modal
        open={confirmLive}
        onClose={() => setConfirmLive(false)}
        tone="warning"
        title="Switch to Live Execution Mode?"
        description="Approved actions will send live emails and update actual customer accounts."
        footer={
          <>
            <Button variant="ghost" data-autofocus onClick={() => setConfirmLive(false)}>
              Keep Dry-run
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                void setMode('live')
                setConfirmLive(false)
              }}
            >
              Confirm Live Mode
            </Button>
          </>
        }
      >
        <p className="flex items-start gap-2 rounded-md border border-risk-med/40 bg-risk-med/10 px-3 py-2 text-sm text-fg">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-risk-med" aria-hidden />
          Actions approved while Live mode is active will be executed immediately.
        </p>
      </Modal>

      <ToastStack />
    </div>
  )
}
