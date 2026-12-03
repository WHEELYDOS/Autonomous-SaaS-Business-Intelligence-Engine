import { useEffect, useRef, useState } from 'react'

export interface LiveFeedEntry {
  id: string
  timestamp: string
  kind: 'customer_event' | 'agent_execution'
  event_type: string
  badge: string
  title: string
  detail: string
  customer_id: string | null
  tone: 'good' | 'info' | 'warn' | 'bad' | 'agent'
  amount: string | null
}

export interface LiveAgentStatus {
  name: string
  status: 'idle' | 'running' | 'completed' | 'error'
  last_run: string | null
  duration_s: number
  processed: number
  detail: string
}

export interface LiveTrendPoint {
  time: string
  timestamp: string
  mrr: number
  mrr_raw: number
  at_risk_mrr: number
  at_risk_accounts: number
  churn_rate: number
  active_users: number
  feature_usage: number
  events_tick: number
}

export interface LiveBusinessKPIs {
  total_customers: number
  active_customers: number
  active_users: number
  new_signups: number
  mrr: number
  arr: number
  total_revenue: number
  churn_rate: number
  retention_rate: number
  at_risk_customers: number
  mrr_at_risk: number
  mrr_at_risk_share: number
  new_subscriptions: number
  cancelled_subscriptions: number
  payment_success_rate: number
  payment_failure_count: number
  risk_distribution: { level: 'High' | 'Medium' | 'Low'; accounts: number; range: string }[]
  subscription_distribution: { plan: string; accounts: number }[]
}

export interface LiveProductKPIs {
  total_feature_usage: number
  feature_adoption_rates: Record<string, number>
  most_used_features: { feature: string; count: number; adoption_pct: number }[]
  least_used_features: { feature: string; count: number; adoption_pct: number }[]
  feature_engagement: number
  product_session_count: number
}

export interface LiveExperimentKPIs {
  treatment_count: number
  treatment_retained: number
  treatment_retention_rate: number
  control_count: number
  control_retained: number
  control_retention_rate: number
  measured_lift_pts: number
}

export interface RealtimeSnapshot {
  type: string
  server_time: string
  display_clock: string
  simulation: {
    scenario: string
    interval_seconds: number
    intensity: number
    target_segment: string
    speed_preset: string
    presentation_mode: boolean | number
    is_running: boolean | number
    watermark_timestamp: string | null
  }
  kpis: {
    business?: LiveBusinessKPIs
    product?: LiveProductKPIs
    experiment?: LiveExperimentKPIs
    total_events_emitted?: number
  }
  agents: LiveAgentStatus[]
  feed: LiveFeedEntry[]
  trends: LiveTrendPoint[]
  causal_evidence_pending: number
  causal_evidence_threshold: number
}

export type StreamConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline'

const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:8000'
const WS_URL = API_BASE.replace(/^http/, 'ws') + '/ws/live'
const SSE_URL = `${API_BASE}/api/stream`

export function useRealtimeStream() {
  const [snapshot, setSnapshot] = useState<RealtimeSnapshot | null>(null)
  const [connection, setConnection] = useState<StreamConnectionStatus>('connecting')
  const retryCount = useRef(0)

  useEffect(() => {
    let closed = false
    let ws: WebSocket | null = null
    let es: EventSource | null = null
    let reconnectTimer: number | null = null

    const scheduleReconnect = () => {
      if (closed) return
      retryCount.current += 1
      const delay = Math.min(5000, 800 * Math.pow(1.4, Math.min(retryCount.current, 5)))
      setConnection('reconnecting')
      reconnectTimer = window.setTimeout(connectWs, delay)
    }

    const connectSseFallback = () => {
      if (closed) return
      try {
        es = new EventSource(SSE_URL)
        es.onopen = () => {
          if (!closed) {
            retryCount.current = 0
            setConnection('connected')
          }
        }
        es.onmessage = (evt) => {
          if (closed) return
          try {
            const data = JSON.parse(evt.data) as RealtimeSnapshot
            setSnapshot(data)
            setConnection('connected')
          } catch {
            /* ignore malformed tick */
          }
        }
        es.onerror = () => {
          es?.close()
          es = null
          scheduleReconnect()
        }
      } catch {
        scheduleReconnect()
      }
    }

    const connectWs = () => {
      if (closed) return
      setConnection(retryCount.current > 0 ? 'reconnecting' : 'connecting')
      try {
        ws = new WebSocket(WS_URL)
        ws.onopen = () => {
          if (!closed) {
            retryCount.current = 0
            setConnection('connected')
          }
        }
        ws.onmessage = (evt) => {
          if (closed) return
          try {
            const data = JSON.parse(evt.data) as RealtimeSnapshot
            setSnapshot(data)
            setConnection('connected')
          } catch {
            /* ignore malformed tick */
          }
        }
        ws.onerror = () => {
          ws?.close()
        }
        ws.onclose = () => {
          ws = null
          if (!closed) {
            // Try SSE fallback once before backoff reconnect
            if (retryCount.current === 0) {
              retryCount.current = 1
              connectSseFallback()
            } else {
              scheduleReconnect()
            }
          }
        }
      } catch {
        connectSseFallback()
      }
    }

    connectWs()

    return () => {
      closed = true
      if (reconnectTimer) window.clearTimeout(reconnectTimer)
      ws?.close()
      es?.close()
    }
  }, [])

  return { snapshot, connection }
}
