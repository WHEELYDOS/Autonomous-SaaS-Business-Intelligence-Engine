import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import {
  LayoutDashboard,
  AlertCircle,
  CheckCircle,
  ClipboardCheck,
  TrendingUp,
  Settings,
  Bell,
} from 'lucide-react'
import { useApp } from '@/state/AppState'
import { useDemoState } from '@/state/DemoState'
import { getDemoPendingRecommendations } from '@/data/demoFullData'
import DemoControls from '@/components/DemoControls'

interface NavItem {
  to: string
  label: string
  icon: typeof LayoutDashboard
  end?: boolean
  badge?: boolean
}

// Simplified navigation for management
const navItems: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/at-risk', label: 'At-Risk Customers', icon: AlertCircle },
  { to: '/recommendations', label: 'Recommendations', icon: CheckCircle, badge: true },
  { to: '/approvals', label: 'Approvals', icon: ClipboardCheck },
  { to: '/results', label: 'Results', icon: TrendingUp },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export default function AppShell() {
  const { pendingIds } = useApp()
  const { demoMode, currentDay } = useDemoState()
  const location = useLocation()
  const [demoPendingCount, setDemoPendingCount] = useState(0)

  useEffect(() => {
    if (!demoMode) {
      setDemoPendingCount(0)
      return
    }
    const sync = () => setDemoPendingCount(getDemoPendingRecommendations(currentDay).length)
    sync()
    window.addEventListener('demo-approval-added', sync)
    window.addEventListener('demo-day-changed', sync)
    window.addEventListener('demo-reset', sync)
    return () => {
      window.removeEventListener('demo-approval-added', sync)
      window.removeEventListener('demo-day-changed', sync)
      window.removeEventListener('demo-reset', sync)
    }
  }, [demoMode, currentDay])

  const badgePendingCount = demoMode ? demoPendingCount : pendingIds.length

  const pageTitle =
    location.pathname === '/'
      ? 'Dashboard'
      : navItems.find((item) => location.pathname.startsWith(item.to) && !item.end)?.label || 'Dashboard'

  useEffect(() => {
    document.title = `${pageTitle} · ChurnIQ`
  }, [pageTitle])

  return (
    <div className="flex h-screen bg-canvas text-text overflow-hidden">
      {/* Sidebar */}
      <aside className="w-64 bg-surface border-r border-border flex flex-col">
        {/* Logo */}
        <div className="h-16 flex items-center px-6 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-accent to-info flex items-center justify-center">
              <TrendingUp size={18} className="text-white" />
            </div>
            <div>
              <div className="font-bold text-white">ChurnIQ</div>
              <div className="text-xs text-text-2">Retention Intelligence</div>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-6 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-accent text-white'
                      : 'text-text-2 hover:bg-elevated hover:text-white'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon size={18} />
                    <span className="flex-1">{item.label}</span>
                    {item.badge && badgePendingCount > 0 && (
                      <span className="bg-warning text-white text-xs font-bold px-2 py-0.5 rounded-full">
                        {badgePendingCount}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            )
          })}
        </nav>

        {/* User info at bottom */}
        <div className="p-4 border-t border-border">
          <div className="flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-elevated transition-all cursor-pointer">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-accent to-info flex items-center justify-center text-white text-sm font-semibold">
              M
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-white truncate">Manager</div>
              <div className="text-xs text-text-2">Executive</div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="h-16 bg-surface border-b border-border flex items-center justify-between px-6">
          <div>
            <h1 className="text-xl font-semibold text-white">{pageTitle}</h1>
          </div>

          {/* Notifications */}
          <div className="flex items-center gap-3">
            {badgePendingCount > 0 && (
              <NavLink
                to="/recommendations"
                className="relative p-2 rounded-lg hover:bg-elevated transition-all"
              >
                <Bell size={20} className="text-text-2" />
                <span className="absolute top-1 right-1 w-2 h-2 bg-warning rounded-full" />
              </NavLink>
            )}
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-7xl mx-auto p-6">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Demo Controls */}
      <DemoControls />
    </div>
  )
}
