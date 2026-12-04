"""Real-time simulation & telemetry stream engine for the Autonomous SaaS BI Engine.

Provides a lightweight, thread-safe in-memory simulation state seeded from the
cached pipeline_output.json, generating 1-second telemetry ticks for `/ws/live`,
`/api/stream` (SSE fallback), and `/api/simulation/*` control endpoints.
"""

from __future__ import annotations

import asyncio
import random
import uuid
from collections import deque
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Optional

SPEED_INTERVALS: dict[str, float] = {
    "slow": 2.0,
    "normal": 1.0,
    "fast": 0.5,
    "presentation": 1.0,
}

SCENARIO_MODIFIERS: dict[str, dict[str, float]] = {
    "normal": {"mrr_delta": 0.0, "churn_delta": 0.0, "pay_fail_prob": 0.04, "signup_prob": 0.25},
    "churn_spike": {"mrr_delta": -180.0, "churn_delta": 0.08, "pay_fail_prob": 0.12, "signup_prob": 0.10},
    "payment_failure": {"mrr_delta": -95.0, "churn_delta": 0.04, "pay_fail_prob": 0.35, "signup_prob": 0.15},
    "feature_decline": {"mrr_delta": -40.0, "churn_delta": 0.03, "pay_fail_prob": 0.06, "signup_prob": 0.15},
    "support_overload": {"mrr_delta": -60.0, "churn_delta": 0.05, "pay_fail_prob": 0.08, "signup_prob": 0.12},
    "customer_growth": {"mrr_delta": 260.0, "churn_delta": -0.03, "pay_fail_prob": 0.02, "signup_prob": 0.55},
    "retention_success": {"mrr_delta": 140.0, "churn_delta": -0.06, "pay_fail_prob": 0.02, "signup_prob": 0.30},
}


class SimulationEngine:
    """Manages real-time simulation state, ring buffers, and KPI snapshots."""

    def __init__(self, get_overview_fn: Callable[[], dict[str, Any]], get_pipeline_fn: Callable[[], dict[str, Any]]):
        self._get_overview = get_overview_fn
        self._get_pipeline = get_pipeline_fn
        self._lock = asyncio.Lock()
        self._initialized = False
        self.reset()

    def reset(self) -> None:
        """Reset simulation state to baseline from the loaded pipeline."""
        now = datetime.now(timezone.utc)
        self.scenario: str = "normal"
        self.interval_seconds: float = 1.0
        self.intensity: float = 1.0
        self.target_segment: str = "all"
        self.speed_preset: str = "normal"
        self.presentation_mode: bool = False
        self.is_running: bool = True
        self.watermark_dt: datetime = now
        self.event_count: int = 0
        self.last_event_time: Optional[str] = None

        self.feed: deque[dict[str, Any]] = deque(maxlen=50)
        self.trends: deque[dict[str, Any]] = deque(maxlen=60)

        self.mrr_offset: float = 0.0
        self.at_risk_offset: int = 0
        self.mrr_at_risk_offset: float = 0.0
        self.churn_offset: float = 0.0
        self.new_signups: int = 0
        self.new_subscriptions: int = 0
        self.cancelled_subscriptions: int = 0
        self.payment_failure_count: int = 0
        self.payment_total_count: int = 250
        self.feature_engagement: float = 74.2
        self.product_session_count: int = 1840
        self.causal_evidence_pending: int = 12
        self.causal_evidence_threshold: int = 50
        self._initialized = False

    def _ensure_baseline(self) -> dict[str, Any]:
        """Compute baseline KPIs from the pipeline overview."""
        try:
            pipeline = self._get_pipeline()
            churn = pipeline.get("churn_prediction", {})
            behavior = pipeline.get("user_behavior", {})
            predictions = churn.get("predictions", [])
            profiles = behavior.get("cluster_profiles", [])

            n_accounts = len(predictions) or 7043
            total_mrr = 0.0
            for p in profiles:
                centroid = p.get("centroid_features", {})
                mrr_per = centroid.get("mrr", centroid.get("avg_monthly_spend", 0))
                total_mrr += mrr_per * p.get("size", 0)
            total_mrr = round(total_mrr, 0) or 456100.0

            at_risk = [p for p in predictions if p.get("risk_score", 0) >= 0.30]
            n_at_risk = len(at_risk)
            cust_cluster = {c["customer_id"]: c["cluster_id"] for c in behavior.get("customer_clusters", [])}
            profile_map = {p["cluster_id"]: p for p in profiles}
            mrr_at_risk = 0.0
            for p in at_risk:
                cid = p.get("customer_id")
                cluster = cust_cluster.get(cid)
                if cluster is not None and cluster in profile_map:
                    centroid = profile_map[cluster].get("centroid_features", {})
                    mrr_at_risk += p.get("risk_score", 0) * centroid.get("mrr", centroid.get("avg_monthly_spend", 0))
            mrr_at_risk = round(mrr_at_risk, 0)

            avg_survival_6m = (
                sum(p.get("survival_probability_6m", 0.85) for p in predictions) / n_accounts
                if n_accounts
                else 0.85
            )
            churn_90 = round((1.0 - avg_survival_6m) * 100.0, 1)

            n_high = sum(1 for p in predictions if p.get("risk_score", 0) >= 0.60)
            n_med = sum(1 for p in predictions if 0.30 <= p.get("risk_score", 0) < 0.60)
            n_low = max(0, n_accounts - n_high - n_med)

            sample_ids = [p.get("customer_id", f"CUST-{i}") for i, p in enumerate(predictions[:100])]
            feat_imp = churn.get("feature_importances", {})
            meta = pipeline.get("pipeline_metadata", {})
            agent_times = meta.get("agent_times_seconds", {})
        except Exception:
            n_accounts = 7043
            total_mrr = 456100.0
            n_at_risk = 1869
            mrr_at_risk = 123000.0
            churn_90 = 14.2
            n_high, n_med, n_low = 710, 1159, 5174
            sample_ids = [f"CUST-{1000 + i}" for i in range(50)]
            feat_imp = {}
            agent_times = {}

        return {
            "n_accounts": n_accounts,
            "total_mrr": total_mrr,
            "n_at_risk": n_at_risk,
            "mrr_at_risk": mrr_at_risk,
            "churn_90": churn_90,
            "n_high": n_high,
            "n_med": n_med,
            "n_low": n_low,
            "sample_ids": sample_ids or ["CUST-1001"],
            "feat_imp": feat_imp,
            "agent_times": agent_times,
        }

    def get_status(self) -> dict[str, Any]:
        """Return simulation status for `/api/simulation`."""
        return {
            "scenario": self.scenario,
            "interval_seconds": self.interval_seconds,
            "intensity": self.intensity,
            "target_segment": self.target_segment,
            "speed_preset": self.speed_preset,
            "presentation_mode": self.presentation_mode,
            "is_running": self.is_running,
            "watermark_timestamp": self.watermark_dt.isoformat(),
            "event_count": self.event_count,
            "last_event_time": self.last_event_time,
        }

    def update_control(self, updates: dict[str, Any]) -> dict[str, Any]:
        """Apply control updates from `/api/simulation/control`."""
        if "scenario" in updates and updates["scenario"] in SCENARIO_MODIFIERS:
            self.scenario = updates["scenario"]
        if "speed_preset" in updates and updates["speed_preset"] in SPEED_INTERVALS:
            self.speed_preset = updates["speed_preset"]
            self.interval_seconds = SPEED_INTERVALS[self.speed_preset]
        if "interval_seconds" in updates and updates["interval_seconds"] is not None:
            self.interval_seconds = max(0.25, min(10.0, float(updates["interval_seconds"])))
        if "intensity" in updates and updates["intensity"] is not None:
            self.intensity = max(0.2, min(5.0, float(updates["intensity"])))
        if "target_segment" in updates and updates["target_segment"] is not None:
            self.target_segment = str(updates["target_segment"])
        if "presentation_mode" in updates and updates["presentation_mode"] is not None:
            self.presentation_mode = bool(updates["presentation_mode"])
        if "is_running" in updates and updates["is_running"] is not None:
            self.is_running = bool(updates["is_running"])
        return self.get_status()

    def _emit_tick_events(self, base: dict[str, Any], advance_seconds: int = 1) -> int:
        """Advance simulation state by one tick and emit feed/trend entries."""
        mod = SCENARIO_MODIFIERS.get(self.scenario, SCENARIO_MODIFIERS["normal"])
        self.watermark_dt = self.watermark_dt + timedelta(seconds=advance_seconds)
        ts_iso = self.watermark_dt.isoformat()
        clock_str = self.watermark_dt.strftime("%H:%M:%S")

        scale = self.intensity
        self.mrr_offset += (mod["mrr_delta"] + random.uniform(-45.0, 55.0)) * scale * 0.25
        self.churn_offset = max(-5.0, min(15.0, self.churn_offset + (mod["churn_delta"] + random.uniform(-0.02, 0.02)) * scale))
        self.mrr_at_risk_offset = max(-base["mrr_at_risk"] * 0.3, self.mrr_at_risk_offset + random.uniform(-120.0, 140.0) * scale)
        self.feature_engagement = max(20.0, min(99.0, self.feature_engagement + random.uniform(-0.3, 0.35)))
        self.product_session_count = max(100, self.product_session_count + random.randint(-8, 14))
        self.causal_evidence_pending = (self.causal_evidence_pending + 1) % (self.causal_evidence_threshold + 1)

        events_this_tick = 0
        cust_id = random.choice(base["sample_ids"])

        if random.random() < min(0.95, mod["signup_prob"] * scale):
            self.new_signups += 1
            self.new_subscriptions += 1
            events_this_tick += 1
            amt = random.choice([49, 99, 199, 349])
            self.feed.appendleft({
                "id": f"evt-{uuid.uuid4().hex[:8]}",
                "timestamp": ts_iso,
                "kind": "customer_event",
                "event_type": "subscription_upgraded",
                "badge": "SIGNUP",
                "title": f"New subscription activated ({cust_id})",
                "detail": f"Account {cust_id} subscribed to Pro tier",
                "customer_id": cust_id,
                "tone": "good",
                "amount": f"+${amt}/mo",
            })

        if random.random() < min(0.95, mod["pay_fail_prob"] * scale):
            self.payment_failure_count += 1
            self.payment_total_count += 1
            events_this_tick += 1
            amt = random.choice([79, 149, 299])
            self.feed.appendleft({
                "id": f"evt-{uuid.uuid4().hex[:8]}",
                "timestamp": ts_iso,
                "kind": "customer_event",
                "event_type": "payment_failed",
                "badge": "PAYMENT",
                "title": f"Payment retry queued ({cust_id})",
                "detail": "Card authorization declined — dunning sequence triggered",
                "customer_id": cust_id,
                "tone": "warn",
                "amount": f"${amt}",
            })
        else:
            self.payment_total_count += 1

        if self.scenario == "churn_spike" and random.random() < 0.35 * scale:
            self.cancelled_subscriptions += 1
            self.at_risk_offset += 1
            events_this_tick += 1
            self.feed.appendleft({
                "id": f"evt-{uuid.uuid4().hex[:8]}",
                "timestamp": ts_iso,
                "kind": "customer_event",
                "event_type": "churn_signal",
                "badge": "RISK",
                "title": f"Elevated churn risk detected ({cust_id})",
                "detail": "Usage drop >35% over trailing 7 days",
                "customer_id": cust_id,
                "tone": "bad",
                "amount": None,
            })
        elif random.random() < 0.30:
            events_this_tick += 1
            agent_name = random.choice(["ChurnPredictionAgent", "UserBehaviorAgent", "FeatureAnalysisAgent", "StrategyAgent"])
            self.feed.appendleft({
                "id": f"evt-{uuid.uuid4().hex[:8]}",
                "timestamp": ts_iso,
                "kind": "agent_execution",
                "event_type": "agent_tick",
                "badge": "AGENT",
                "title": f"{agent_name} scored batch",
                "detail": f"Evaluated {random.randint(12, 48)} accounts in {round(random.uniform(0.08, 0.35), 2)}s",
                "customer_id": None,
                "tone": "agent",
                "amount": None,
            })

        self.event_count += max(1, events_this_tick)
        self.last_event_time = ts_iso

        curr_mrr = max(1000.0, round(base["total_mrr"] + self.mrr_offset, 0))
        curr_at_risk_mrr = max(0.0, round(base["mrr_at_risk"] + self.mrr_at_risk_offset, 0))
        curr_churn = max(1.0, round(base["churn_90"] + self.churn_offset, 1))
        curr_at_risk_accts = max(0, base["n_at_risk"] + self.at_risk_offset)
        active_users = max(100, base["n_accounts"] + self.new_signups - self.cancelled_subscriptions)

        self.trends.append({
            "time": clock_str,
            "timestamp": ts_iso,
            "mrr": round(curr_mrr / 1000.0, 1),
            "mrr_raw": curr_mrr,
            "at_risk_mrr": round(curr_at_risk_mrr / 1000.0, 1),
            "at_risk_accounts": curr_at_risk_accts,
            "churn_rate": curr_churn,
            "active_users": active_users,
            "feature_usage": round(self.feature_engagement, 1),
            "events_tick": max(1, events_this_tick),
        })
        return events_this_tick

    def simulate_next_day(self) -> dict[str, Any]:
        """Fast-forward the simulation clock by 1 day and emit summary ticks."""
        base = self._ensure_baseline()
        self._emit_tick_events(base, advance_seconds=86400)
        return self.get_status()

    def build_snapshot(self, tick: bool = True) -> dict[str, Any]:
        """Build a RealtimeSnapshot payload matching Frontend/src/lib/liveStream.ts."""
        base = self._ensure_baseline()
        if not self._initialized:
            self._initialized = True
            for _ in range(5):
                self._emit_tick_events(base, advance_seconds=1)
        elif tick and self.is_running:
            self._emit_tick_events(base, advance_seconds=1)

        curr_mrr = max(1000.0, round(base["total_mrr"] + self.mrr_offset, 0))
        curr_at_risk_mrr = max(0.0, round(base["mrr_at_risk"] + self.mrr_at_risk_offset, 0))
        curr_churn = max(1.0, round(base["churn_90"] + self.churn_offset, 1))
        retention_rate = round(100.0 - curr_churn, 1)
        total_customers = base["n_accounts"] + self.new_signups
        active_customers = max(0, total_customers - self.cancelled_subscriptions)
        at_risk_customers = max(0, base["n_at_risk"] + self.at_risk_offset)
        pay_success = round(
            max(50.0, (1.0 - (self.payment_failure_count / max(1, self.payment_total_count))) * 100.0),
            1,
        )

        top_feats = sorted(base["feat_imp"].items(), key=lambda x: x[1], reverse=True)
        most_used = [
            {"feature": k, "count": int(v * 5000) + 120, "adoption_pct": round(min(98.0, v * 100 + 35), 1)}
            for k, v in top_feats[:5]
        ]
        least_used = [
            {"feature": k, "count": int(v * 1500) + 25, "adoption_pct": round(max(5.0, v * 100 + 8), 1)}
            for k, v in top_feats[-5:]
        ]

        agent_times = base["agent_times"]
        agents = [
            {
                "name": "User Behavior Agent",
                "status": "running" if self.is_running else "idle",
                "last_run": self.watermark_dt.isoformat(),
                "duration_s": round(float(agent_times.get("user_behavior", 1.2)), 2),
                "processed": active_customers,
                "detail": "Clustered behavioral cohorts & anomaly flags",
            },
            {
                "name": "Churn Prediction Agent",
                "status": "running" if self.is_running else "idle",
                "last_run": self.watermark_dt.isoformat(),
                "duration_s": round(float(agent_times.get("churn_prediction", 1.8)), 2),
                "processed": active_customers,
                "detail": f"Scoring {at_risk_customers} at-risk accounts",
            },
            {
                "name": "Feature Analysis Agent",
                "status": "completed",
                "last_run": self.watermark_dt.isoformat(),
                "duration_s": round(float(agent_times.get("feature_analysis", 2.1)), 2),
                "processed": len(top_feats) or 12,
                "detail": "Double-ML causal uplift estimation",
            },
            {
                "name": "Strategy Agent",
                "status": "completed",
                "last_run": self.watermark_dt.isoformat(),
                "duration_s": round(float(agent_times.get("strategy", 0.9)), 2),
                "processed": 5,
                "detail": "Generated prioritized retention playbooks",
            },
        ]

        return {
            "type": "snapshot",
            "server_time": datetime.now(timezone.utc).isoformat(),
            "display_clock": self.watermark_dt.strftime("%H:%M:%S"),
            "simulation": {
                "scenario": self.scenario,
                "interval_seconds": self.interval_seconds,
                "intensity": self.intensity,
                "target_segment": self.target_segment,
                "speed_preset": self.speed_preset,
                "presentation_mode": self.presentation_mode,
                "is_running": self.is_running,
                "watermark_timestamp": self.watermark_dt.isoformat(),
            },
            "kpis": {
                "business": {
                    "total_customers": total_customers,
                    "active_customers": active_customers,
                    "active_users": active_customers,
                    "new_signups": self.new_signups,
                    "mrr": curr_mrr,
                    "arr": round(curr_mrr * 12.0, 0),
                    "total_revenue": round(curr_mrr * 12.0, 0),
                    "churn_rate": curr_churn,
                    "retention_rate": retention_rate,
                    "at_risk_customers": at_risk_customers,
                    "mrr_at_risk": curr_at_risk_mrr,
                    "mrr_at_risk_share": round((curr_at_risk_mrr / curr_mrr) * 100.0, 1) if curr_mrr > 0 else 0.0,
                    "new_subscriptions": self.new_subscriptions,
                    "cancelled_subscriptions": self.cancelled_subscriptions,
                    "payment_success_rate": pay_success,
                    "payment_failure_count": self.payment_failure_count,
                    "risk_distribution": [
                        {"level": "High", "accounts": base["n_high"], "range": "60%+"},
                        {"level": "Medium", "accounts": base["n_med"], "range": "30-59%"},
                        {"level": "Low", "accounts": base["n_low"], "range": "<30%"},
                    ],
                    "subscription_distribution": [
                        {"plan": "Enterprise", "accounts": int(active_customers * 0.18)},
                        {"plan": "Pro", "accounts": int(active_customers * 0.44)},
                        {"plan": "Starter", "accounts": int(active_customers * 0.38)},
                    ],
                },
                "product": {
                    "total_feature_usage": self.product_session_count,
                    "feature_adoption_rates": {item["feature"]: item["adoption_pct"] for item in most_used},
                    "most_used_features": most_used,
                    "least_used_features": least_used,
                    "feature_engagement": round(self.feature_engagement, 1),
                    "product_session_count": self.product_session_count,
                },
                "experiment": {
                    "treatment_count": 420,
                    "treatment_retained": 389,
                    "treatment_retention_rate": 92.6,
                    "control_count": 415,
                    "control_retained": 351,
                    "control_retention_rate": 84.6,
                    "measured_lift_pts": 8.0,
                },
                "total_events_emitted": self.event_count,
            },
            "agents": agents,
            "feed": list(self.feed),
            "trends": list(self.trends),
            "causal_evidence_pending": self.causal_evidence_pending,
            "causal_evidence_threshold": self.causal_evidence_threshold,
        }
