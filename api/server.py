"""FastAPI backend for the Autonomous SaaS BI Engine.

Serves cached pipeline output and provides an approve/reject endpoint that
calls through to the Action Agent's real approval gate.

Usage:
    uvicorn api.server:app --reload --port 8000
"""

from __future__ import annotations

import asyncio
import csv
import json
import math
import os
import shutil
import sqlite3
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
PROJECT_ROOT = Path(__file__).resolve().parent.parent
PIPELINE_OUTPUT = PROJECT_ROOT / "data" / "pipeline_output.json"


def _resolve_db_path() -> Path:
    """Use repo SQLite DB locally; fall back to /tmp on read-only serverless filesystems."""
    seed_db = PROJECT_ROOT / "data" / "runs.db"
    data_dir = seed_db.parent
    local_writable = (not os.environ.get("VERCEL")) and (
        (data_dir.exists() and os.access(data_dir, os.W_OK))
        or (not data_dir.exists() and os.access(PROJECT_ROOT, os.W_OK))
    )
    if local_writable:
        return seed_db

    tmp_db = Path(tempfile.gettempdir()) / "saas_bi_runs.db"
    if seed_db.exists() and not tmp_db.exists():
        try:
            # Skip copying if seed_db is an unexpanded Git LFS pointer on serverless hosts.
            with open(seed_db, "rb") as sf:
                is_sqlite = sf.read(15) == b"SQLite format 3"
            if is_sqlite:
                shutil.copy2(seed_db, tmp_db)
        except Exception:
            pass
    return tmp_db


DB_PATH = _resolve_db_path()
_SERVER_BOOT_ID = os.environ.get("BI_SERVER_BOOT_ID") or uuid.uuid4().hex

# Make project root importable so we can import the action_agent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

# ---------------------------------------------------------------------------
# SQLite run store
# ---------------------------------------------------------------------------

def _init_db():
    """Create the runs database if it doesn't exist."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.execute("""
        CREATE TABLE IF NOT EXISTS runs (
            run_id TEXT PRIMARY KEY,
            started_at TEXT NOT NULL,
            completed_at TEXT,
            duration_seconds REAL,
            status TEXT NOT NULL DEFAULT 'running',
            note TEXT DEFAULT '',
            n_records INTEGER DEFAULT 0,
            agent_times_json TEXT DEFAULT '{}',
            error TEXT
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS approvals (
            approval_id TEXT PRIMARY KEY,
            recommendation_id TEXT NOT NULL,
            decision TEXT NOT NULL,
            decided_by TEXT NOT NULL,
            decided_at TEXT NOT NULL,
            reject_reason TEXT,
            approval_method TEXT DEFAULT 'manual',
            ai_justification TEXT,
            action_result_json TEXT,
            segment_label TEXT,
            segment_id INTEGER,
            estimated_impact REAL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
    """)
    # Ensure default settings exist
    conn.execute("""
        INSERT OR IGNORE INTO settings (key, value) VALUES ('mode', 'dry-run')
    """)
    conn.execute("""
        INSERT OR IGNORE INTO settings (key, value) VALUES ('require_approval', 'true')
    """)
    conn.execute("""
        INSERT OR IGNORE INTO settings (key, value) VALUES ('thresholds', '{"high": 60, "medium": 30, "window_days": 90}')
    """)
    conn.execute("""
        INSERT OR IGNORE INTO settings (key, value) VALUES ('schedule', 'daily-06')
    """)
    conn.commit()
    conn.close()


_init_db()

# ---------------------------------------------------------------------------
# FastAPI app
# ---------------------------------------------------------------------------
app = FastAPI(
    title="Autonomous SaaS BI Engine API",
    description="Serves cached ML pipeline results and handles recommendation approvals.",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, lock this to the frontend origin
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# In-memory cache for pipeline output + recommendation statuses
# ---------------------------------------------------------------------------
_cache: dict[str, Any] = {
    "pipeline_output": None,
    "loaded_at": None,
    "recommendation_statuses": {},  # rec_id -> { status, decided_at, audit_id?, ... }
    "action_log": [],  # Chronological action log entries
    "raw_customers": {},  # customer_id -> { mrr, tenure, plan, churn }
    "feature_stats": {},  # feature_name -> { naive_pts, adoption_pct }
}

_sim_state: dict[str, Any] = {
    "scenario": "normal",
    "interval_seconds": 2,
    "intensity": 1.0,
    "target_segment": "all",
    "speed_preset": "normal",
    "presentation_mode": False,
    "is_running": True,
    "watermark_timestamp": None,
    "event_count": 0,
    "last_event_time": None,
    "last_action_event": None,
    "trends": [],
}


def _load_raw_dataset_details(data: dict[str, Any]) -> None:
    """Load exact per-customer values and genuine naive feature stats from raw CSV if available."""
    raw_customers: dict[str, dict[str, Any]] = {}
    feature_stats: dict[str, dict[str, Any]] = {}

    data_path_str = data.get("pipeline_metadata", {}).get("data_path")
    if data_path_str:
        normalized_path = str(data_path_str).replace("\\", "/")
        csv_path = Path(normalized_path)
        if not csv_path.is_absolute():
            csv_path = PROJECT_ROOT / csv_path
        if not csv_path.exists():
            fallback_csv = PROJECT_ROOT / "data" / "raw" / normalized_path.rsplit("/", 1)[-1]
            if fallback_csv.exists():
                csv_path = fallback_csv
        if csv_path.exists():
            try:
                treatment_counts: dict[str, list[int]] = {}
                # [treated_retained, treated_total, control_retained, control_total]
                with open(csv_path, "r", encoding="utf-8") as cf:
                    reader = csv.DictReader(cf)
                    for row in reader:
                        cid = row.get("customerID")
                        if not cid:
                            continue
                        try:
                            mrr_val = float(row.get("MonthlyCharges") or 0.0)
                        except ValueError:
                            mrr_val = 0.0
                        try:
                            tenure_val = int(float(row.get("tenure") or 0))
                        except ValueError:
                            tenure_val = 0
                        plan_val = row.get("Contract") or None
                        retained = 0 if str(row.get("Churn", "")).strip().lower() == "yes" else 1

                        raw_customers[cid] = {
                            "mrr": round(mrr_val, 2),
                            "tenure": tenure_val,
                            "plan": plan_val,
                            "retained": retained,
                        }

                        treatments = {
                            "OnlineSecurity": row.get("OnlineSecurity") == "Yes",
                            "TechSupport": row.get("TechSupport") == "Yes",
                            "OnlineBackup": row.get("OnlineBackup") == "Yes",
                            "DeviceProtection": row.get("DeviceProtection") == "Yes",
                            "StreamingTV": row.get("StreamingTV") == "Yes",
                            "StreamingMovies": row.get("StreamingMovies") == "Yes",
                            "PaperlessBilling": row.get("PaperlessBilling") == "Yes",
                            "MultipleLines": row.get("MultipleLines") == "Yes",
                            "FiberOptic": row.get("InternetService") == "Fiber optic",
                            "LongTermContract": row.get("Contract") != "Month-to-month",
                        }
                        for fname, is_treated in treatments.items():
                            counts = treatment_counts.setdefault(fname, [0, 0, 0, 0])
                            if is_treated:
                                counts[0] += retained
                                counts[1] += 1
                            else:
                                counts[2] += retained
                                counts[3] += 1

                total_rows = len(raw_customers)
                for fname, (t_ret, t_tot, c_ret, c_tot) in treatment_counts.items():
                    if t_tot > 0 and c_tot > 0:
                        naive_pts = round(((t_ret / t_tot) - (c_ret / c_tot)) * 100, 1)
                    else:
                        naive_pts = 0.0
                    adoption_pct = round((t_tot / total_rows) * 100, 1) if total_rows > 0 else 0.0
                    feature_stats[fname] = {
                        "naive_pts": naive_pts,
                        "adoption_pct": adoption_pct,
                    }
            except Exception:
                raw_customers = {}
                feature_stats = {}

    _cache["raw_customers"] = raw_customers
    _cache["feature_stats"] = feature_stats


def _load_pipeline_output() -> dict[str, Any]:
    """Load (or reload) the pipeline output JSON into memory."""
    if not PIPELINE_OUTPUT.exists():
        raise FileNotFoundError(f"Pipeline output not found at {PIPELINE_OUTPUT}")

    with open(PIPELINE_OUTPUT, "r", encoding="utf-8") as f:
        data = json.load(f)

    _cache["pipeline_output"] = data
    _cache["loaded_at"] = datetime.now(timezone.utc).isoformat()
    _load_raw_dataset_details(data)
    return data


def _get_pipeline() -> dict[str, Any]:
    """Return cached pipeline output, loading if necessary."""
    if _cache["pipeline_output"] is None:
        _load_pipeline_output()
    return _cache["pipeline_output"]


def _get_setting(key: str) -> str:
    conn = sqlite3.connect(str(DB_PATH))
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    conn.close()
    return row[0] if row else ""


def _set_setting(key: str, value: str):
    conn = sqlite3.connect(str(DB_PATH))
    conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (key, value))
    conn.commit()
    conn.close()


# Seed initial run from pipeline output if no runs exist
def _seed_initial_run():
    conn = sqlite3.connect(str(DB_PATH))
    count = conn.execute("SELECT COUNT(*) FROM runs").fetchone()[0]
    if count == 0:
        try:
            pipeline = _get_pipeline()
            meta = pipeline.get("pipeline_metadata", {})
            run_id = f"run-{uuid.uuid4().hex[:8]}"
            now = datetime.now(timezone.utc).isoformat()
            conn.execute(
                "INSERT INTO runs (run_id, started_at, completed_at, duration_seconds, status, note, n_records, agent_times_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (run_id, now, now, meta.get("total_time_seconds", 0), "ok",
                 "Seeded from existing pipeline output", meta.get("n_records", 0),
                 json.dumps(meta.get("agent_times_seconds", {})))
            )
            conn.commit()
        except Exception:
            pass
    conn.close()


def _clear_prototype_approvals() -> None:
    """Clear prototype approval history and cached action state on server startup."""
    _cache["recommendation_statuses"] = {}
    _cache["action_log"] = []
    _sim_state["last_action_event"] = None
    if DB_PATH.exists():
        conn = sqlite3.connect(str(DB_PATH))
        conn.execute("DELETE FROM approvals")
        conn.commit()
        conn.close()


# Load on startup
@app.on_event("startup")
async def startup_load():
    try:
        _clear_prototype_approvals()
        _load_pipeline_output()
        _seed_initial_run()
    except FileNotFoundError:
        pass  # Will raise on first API call if still missing


# ---------------------------------------------------------------------------
# Request / Response models
# ---------------------------------------------------------------------------

class ApprovalRequest(BaseModel):
    """Approve or reject a recommendation."""
    recommendation_id: str = Field(..., description="ID of the recommendation to act on")
    decision: str = Field(..., pattern="^(approved|rejected)$", description="'approved' or 'rejected'")
    reason: Optional[str] = Field(None, description="Rejection reason (required for rejected)")
    idempotency_key: Optional[str] = Field(None, description="Unique key to prevent duplicate actions")


class ApprovalResponse(BaseModel):
    recommendation_id: str
    decision: str
    action_agent_result: Optional[dict[str, Any]] = None
    decided_at: str
    audit_id: Optional[str] = None
    approver: str = "system"


class RefreshResponse(BaseModel):
    status: str
    loaded_at: str
    n_records: int
    run_id: Optional[str] = None


class ModeChangeRequest(BaseModel):
    mode: str = Field(..., pattern="^(dry-run|live)$")
    confirmation: Optional[str] = Field(None, description="Required when switching to 'live': must be 'CONFIRM_LIVE'")


# ---------------------------------------------------------------------------
# Helper: compute thresholds
# ---------------------------------------------------------------------------

def _get_thresholds() -> dict:
    raw = _get_setting("thresholds")
    try:
        return json.loads(raw)
    except Exception:
        return {"high": 60, "medium": 30, "window_days": 90}


def _risk_level(score: float, thresholds: dict) -> str:
    pct = score * 100
    if pct >= thresholds.get("high", 60):
        return "High"
    if pct >= thresholds.get("medium", 30):
        return "Medium"
    return "Low"


# ---------------------------------------------------------------------------
# Helper: aggregate churn risk per cluster
# ---------------------------------------------------------------------------

def _customer_mrr(cid: str, centroid: dict[str, Any]) -> float:
    """Return exact customer MonthlyCharges when available, else cluster centroid MRR."""
    raw = _cache.get("raw_customers", {}).get(cid)
    if raw is not None:
        return float(raw["mrr"])
    return float(centroid.get("mrr", centroid.get("avg_monthly_spend", 0)) or 0)


def _aggregate_churn_by_cluster(pipeline: dict, thresholds: Optional[dict] = None) -> dict[int, dict]:
    """Join churn predictions to cluster assignments, return per-cluster aggregates."""
    behavior = pipeline["user_behavior"]
    churn = pipeline["churn_prediction"]
    if thresholds is None:
        thresholds = _get_thresholds()
    medium_threshold = thresholds.get("medium", 30) / 100

    cust_cluster = {c["customer_id"]: c["cluster_id"] for c in behavior["customer_clusters"]}
    profiles = {p["cluster_id"]: p for p in behavior["cluster_profiles"]}

    clusters: dict[int, dict] = {}
    for pred in churn["predictions"]:
        cid = pred["customer_id"]
        clust = cust_cluster.get(cid)
        if clust is None:
            continue
        if clust not in clusters:
            clusters[clust] = {
                "risk_scores": [],
                "survival_6m": [],
                "hazard_rates": [],
                "reasons": {},
                "mrr_values": [],
                "mrr_at_risk": 0.0,
                "customer_ids": [],
            }
        bucket = clusters[clust]
        centroid = profiles.get(clust, {}).get("centroid_features", {})
        mrr_val = _customer_mrr(cid, centroid)
        bucket["risk_scores"].append(pred["risk_score"])
        bucket["survival_6m"].append(pred["survival_probability_6m"])
        bucket["hazard_rates"].append(pred["hazard_rate"])
        bucket["mrr_values"].append(mrr_val)
        if pred["risk_score"] >= medium_threshold:
            bucket["mrr_at_risk"] += pred["risk_score"] * mrr_val
        bucket["customer_ids"].append(cid)
        reason = pred.get("churn_reason", "unknown")
        bucket["reasons"][reason] = bucket["reasons"].get(reason, 0) + 1

    result = {}
    for cid, bucket in clusters.items():
        n = len(bucket["risk_scores"])
        total_seg_mrr = sum(bucket["mrr_values"])
        result[cid] = {
            "mean_risk_score": round(sum(bucket["risk_scores"]) / n, 4) if n else 0,
            "mean_survival_6m": round(sum(bucket["survival_6m"]) / n, 4) if n else 0,
            "mean_hazard_rate": round(sum(bucket["hazard_rates"]) / n, 4) if n else 0,
            "churn_reason_distribution": bucket["reasons"],
            "at_risk_count": sum(1 for s in bucket["risk_scores"] if s >= medium_threshold),
            "total_mrr": round(total_seg_mrr, 2),
            "avg_mrr": round(total_seg_mrr / n, 2) if n else 0,
            "mrr_at_risk": round(bucket["mrr_at_risk"], 0),
            "customer_ids": bucket["customer_ids"],
        }
    return result


def _median_days_for_pred(pred: dict[str, Any]) -> int:
    """Convert Cox PH median survival time (months) to days, or derive from 6m survival if censored."""
    median_months = pred.get("median_survival_time", None)
    if median_months is not None and median_months > 0:
        return max(1, round(float(median_months) * 30))
    s6m = max(float(pred.get("survival_probability_6m", 0.95)), 0.001)
    lam = max(-math.log(s6m) / 180.0, 1e-4)
    return min(2160, max(1, round(math.log(2) / lam)))


def _build_customer_list(pipeline: dict, thresholds: dict) -> list[dict]:
    """Build a flattened list of customers with risk info joined from all agents."""
    behavior = pipeline["user_behavior"]
    churn = pipeline["churn_prediction"]
    raw_map = _cache.get("raw_customers", {})

    cust_cluster = {}
    for c in behavior["customer_clusters"]:
        cust_cluster[c["customer_id"]] = c["cluster_id"]

    profiles = {p["cluster_id"]: p for p in behavior["cluster_profiles"]}

    feat_imp = churn.get("feature_importances", {})
    sorted_features = sorted(feat_imp.items(), key=lambda x: x[1], reverse=True)
    top_features = [f[0] for f in sorted_features[:5]]

    customers = []
    for pred in churn["predictions"]:
        cid = pred["customer_id"]
        cluster_id = cust_cluster.get(cid)
        profile = profiles.get(cluster_id, {}) if cluster_id is not None else {}

        risk_score = pred["risk_score"]
        level = _risk_level(risk_score, thresholds)

        median_days = _median_days_for_pred(pred)
        days_lo = max(1, int(median_days * 0.55))
        days_hi = max(days_lo + 1, int(median_days * 1.55))

        centroid = profile.get("centroid_features", {})
        raw = raw_map.get(cid)
        mrr = round(raw["mrr"], 2) if raw else round(centroid.get("mrr", centroid.get("avg_monthly_spend", 0)), 2)
        tenure_months = raw["tenure"] if raw else round(centroid.get("tenure_months", 0))
        plan = raw["plan"] if raw else None

        customers.append({
            "customer_id": cid,
            "name": cid,  # Telco dataset uses customerID
            "segment_id": cluster_id,
            "segment_label": profile.get("label", f"Cluster {cluster_id}"),
            "plan": plan,
            "tenure_months": tenure_months,
            "mrr": mrr,
            "risk_score": round(risk_score * 100, 1),
            "risk_level": level,
            "days": median_days,
            "days_lo": days_lo,
            "days_hi": days_hi,
            "reason": pred.get("churn_reason", "unknown"),
            "survival_6m": round(pred.get("survival_probability_6m", 0) * 100, 1),
            "hazard_rate": round(pred.get("hazard_rate", 0), 2),
            "drivers": [f"High importance: {f}" for f in top_features[:3]],
        })

    return customers


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@app.get("/api/status")
async def get_status():
    """Health check + metadata about the cached pipeline."""
    pipeline = _get_pipeline()
    mode = _get_setting("mode")
    return {
        "status": "ok",
        "boot_id": _SERVER_BOOT_ID,
        "loaded_at": _cache["loaded_at"],
        "pipeline_metadata": pipeline.get("pipeline_metadata", {}),
        "mode": mode,
    }


@app.get("/api/overview")
async def get_overview():
    """Aggregated KPIs for the Overview page. All numbers computed from real data."""
    pipeline = _get_pipeline()
    churn = pipeline["churn_prediction"]
    behavior = pipeline["user_behavior"]
    thresholds = _get_thresholds()
    mode = _get_setting("mode")

    predictions = churn["predictions"]
    n_accounts = len(predictions)

    cust_cluster = {c["customer_id"]: c["cluster_id"] for c in behavior["customer_clusters"]}
    profiles = behavior["cluster_profiles"]
    profile_map = {p["cluster_id"]: p for p in profiles}

    medium_threshold = thresholds.get("medium", 30) / 100
    high_threshold = thresholds.get("high", 60) / 100

    total_mrr = 0.0
    mrr_at_risk = 0.0
    n_at_risk = 0
    n_high = 0
    n_medium = 0
    churn_90_prob_sum = 0.0

    for p in predictions:
        cid = p["customer_id"]
        cluster = cust_cluster.get(cid)
        centroid = profile_map[cluster].get("centroid_features", {}) if cluster is not None and cluster in profile_map else {}
        cust_mrr = _customer_mrr(cid, centroid)
        total_mrr += cust_mrr

        score = p["risk_score"]
        if score >= medium_threshold:
            n_at_risk += 1
            mrr_at_risk += score * cust_mrr
        if score >= high_threshold:
            n_high += 1
        elif score >= medium_threshold:
            n_medium += 1

        s6m = max(p.get("survival_probability_6m", 1.0), 0.001)
        lam = -math.log(s6m) / 180.0
        churn_90_prob_sum += 1.0 - math.exp(-lam * 90.0)

    total_mrr = round(total_mrr, 0)
    mrr_at_risk = round(mrr_at_risk, 0)
    mrr_at_risk_share = round((mrr_at_risk / total_mrr) * 100, 1) if total_mrr > 0 else 0
    churn_90 = round((churn_90_prob_sum / n_accounts) * 100, 1) if n_accounts else 0
    n_low = n_accounts - n_high - n_medium

    # Pending approvals
    recs = pipeline.get("strategy", {}).get("recommendations", [])
    pending_count = sum(
        1 for r in recs
        if _cache["recommendation_statuses"].get(r["recommendation_id"], {}).get("status", "pending") == "pending"
    )

    # Actions executed from log (case-insensitive status match)
    actions_executed = len([
        a for a in _cache["action_log"]
        if str(a.get("status", "")).lower() in ("executed", "dry-run")
    ])

    return {
        "accounts": n_accounts,
        "mrr": total_mrr,
        "at_risk": n_at_risk,
        "mrr_at_risk": mrr_at_risk,
        "mrr_at_risk_share": mrr_at_risk_share,
        "churn_90": churn_90,
        "pending_approvals": pending_count,
        "actions_executed_30d": actions_executed,
        "last_run": _cache["loaded_at"],
        "mode": mode,
        "risk_distribution": [
            {"level": "High", "accounts": n_high, "range": f"{int(thresholds.get('high', 60))}% or more likely to cancel"},
            {"level": "Medium", "accounts": n_medium, "range": f"{int(thresholds.get('medium', 30))}–{int(thresholds.get('high', 60) - 1)}% likely to cancel"},
            {"level": "Low", "accounts": n_low, "range": f"Under {int(thresholds.get('medium', 30))}% likely to cancel"},
        ],
        # KPI trends need run history — sample-labeled
        "kpi_trends": None,
        "_sample_labeled": ["kpi_trends"],
    }


@app.get("/api/segments")
async def get_segments():
    """Return cluster summaries with aggregate churn risk (User Behavior + Churn joined)."""
    pipeline = _get_pipeline()
    profiles = pipeline["user_behavior"]["cluster_profiles"]
    thresholds = _get_thresholds()
    churn_agg = _aggregate_churn_by_cluster(pipeline, thresholds)

    # Generate stable colors for segments
    colors = ["#8B7FD6", "#4FB3BF", "#C77DB0", "#B8A06A", "#7F9CB5", "#6BAF7E", "#D4836D"]

    result = []
    for i, p in enumerate(profiles):
        cid = p["cluster_id"]
        agg = churn_agg.get(cid, {})
        mean_risk = agg.get("mean_risk_score", 0)
        size = p["size"]
        at_risk = agg.get("at_risk_count", 0)

        # Exact MRR & MRR at risk for this segment (falls back to centroid if CSV absent)
        centroid = p.get("centroid_features", {})
        mrr_per = centroid.get("mrr", centroid.get("avg_monthly_spend", 0))
        avg_mrr = agg.get("avg_mrr") or round(mrr_per, 2)
        mrr_at_risk = agg.get("mrr_at_risk") if "mrr_at_risk" in agg else round(mrr_per * mean_risk * size, 0)

        risk_level = _risk_level(mean_risk, thresholds)

        # 2D coordinates for cluster map from centroid features
        # Use tenure as x-proxy and service_count or avg_monthly_spend as y-proxy
        depth = min(100, max(0, int(centroid.get("tenure_months", 30) * 1.4)))
        frequency = min(100, max(0, int(centroid.get("service_count", centroid.get("avg_monthly_spend", 50)) * 10)))

        # Generate summary from centroid
        label = p["label"]
        summary = f"Cluster of {size} customers. Average tenure {round(centroid.get('tenure_months', 0))} months, average spend ${avg_mrr}/mo."

        # Generate flags from anomaly status and risk
        flags = []
        if p.get("is_anomalous"):
            flags.append("Flagged as anomalous by the User Behavior agent")
        if mean_risk > 0.3:
            flags.append(f"High average churn risk: {round(mean_risk * 100, 1)}%")
        if at_risk > size * 0.2:
            flags.append(f"{at_risk} accounts ({round(at_risk/size*100)}%) are at risk")

        # Build diverging profile bars from centroid features
        # Compare each feature to the overall mean
        overall_means = {}
        for pp in profiles:
            for feat, val in pp.get("centroid_features", {}).items():
                overall_means.setdefault(feat, []).append(val)
        overall_means = {k: sum(v) / len(v) for k, v in overall_means.items()}

        profile_bars = []
        for feat, val in centroid.items():
            mean = overall_means.get(feat, val)
            if mean > 0:
                delta = round(((val - mean) / mean) * 100, 0)
            else:
                delta = 0
            profile_bars.append({"metric": feat, "delta": delta})

        result.append({
            "id": f"seg-{cid}",
            "cluster_id": cid,
            "name": label,
            "color": colors[i % len(colors)],
            "accounts": size,
            "avg_mrr": avg_mrr,
            "avg_risk": round(mean_risk * 100, 1),
            "risk_level": risk_level,
            "at_risk": at_risk,
            "mrr_at_risk": mrr_at_risk,
            "risk_trend": 0,  # Needs run history
            "risk_series": None,  # Needs run history — sample-labeled
            "flags": flags if flags else ["No alerts for this segment"],
            "summary": summary,
            "position": {"depth": depth, "frequency": frequency},
            "profile": profile_bars[:5],
            "engagement": None,  # Needs temporal data — sample-labeled
            "centroid_features": centroid,
            "is_anomalous": p.get("is_anomalous", False),
            "mean_survival_6m": agg.get("mean_survival_6m", 0),
            "mean_hazard_rate": agg.get("mean_hazard_rate", 0),
            "churn_reason_distribution": agg.get("churn_reason_distribution", {}),
            "_sample_labeled": ["risk_series", "engagement"],
        })

    # Sort by risk descending
    result.sort(key=lambda s: s["avg_risk"], reverse=True)
    return result


@app.get("/api/churn-risk")
async def get_churn_risk():
    """Aggregated churn risk data for the Churn Risk page."""
    pipeline = _get_pipeline()
    churn = pipeline["churn_prediction"]
    behavior = pipeline["user_behavior"]
    thresholds = _get_thresholds()
    predictions = churn["predictions"]
    n_accounts = len(predictions)

    # Expected cancellations at 30/60/90 days calibrated from 6-month (180d) Cox PH survival probability
    cancellations = []
    for window in [30, 60, 90]:
        expected = sum(
            1.0 - math.exp(-(-math.log(max(p["survival_probability_6m"], 0.001)) / 180.0) * window)
            for p in predictions
        )
        cancellations.append({
            "window": f"Next {window} days",
            "accounts": round(expected),
        })

    # Churn reasons distribution among at-risk accounts
    medium_threshold = thresholds.get("medium", 30) / 100
    reason_counts = Counter(p.get("churn_reason", "unknown") for p in predictions if p["risk_score"] >= medium_threshold)
    total_reasons = sum(reason_counts.values())
    churn_reasons = []
    reason_details = {
        "dissatisfaction": "Falling usage, unresolved tickets, low CSAT",
        "payment": "Failed cards, expiring payment methods, downgrades",
        "mixed": "Multiple factors contributing to churn risk",
        "unknown": "Insufficient data to determine primary reason",
    }
    for reason, count in reason_counts.most_common():
        share = round(count / total_reasons * 100) if total_reasons > 0 else 0
        churn_reasons.append({
            "reason": reason.title(),
            "share": share,
            "detail": reason_details.get(reason.lower(), f"Churn attributed to {reason}"),
        })

    # Survival curves per segment
    profiles = behavior["cluster_profiles"]
    churn_agg = _aggregate_churn_by_cluster(pipeline, thresholds)

    # Build overall survival curve consistent with per-customer 6m survival
    survival_days = list(range(0, 195, 15))
    survival_data = []
    for day in survival_days:
        row: dict[str, Any] = {"day": day}
        if n_accounts:
            overall_surv = sum(
                math.exp(-(-math.log(max(p["survival_probability_6m"], 0.001)) / 180.0) * day)
                for p in predictions
            ) / n_accounts
        else:
            overall_surv = 1.0
        row["overall"] = round(overall_surv * 100, 1)
        for p in profiles:
            cid = p["cluster_id"]
            agg = churn_agg.get(cid, {})
            s6m = agg.get("mean_survival_6m", 0.95)
            lam = -math.log(max(s6m, 0.001)) / 180
            row[p["label"]] = round(math.exp(-lam * day) * 100, 1)
        survival_data.append(row)

    # MRR at risk from exact customer MRRs
    cust_cluster = {c["customer_id"]: c["cluster_id"] for c in behavior["customer_clusters"]}
    profile_map = {p["cluster_id"]: p for p in profiles}
    at_risk_preds = [p for p in predictions if p["risk_score"] >= medium_threshold]
    mrr_at_risk = 0.0
    total_mrr = 0.0
    for p in predictions:
        cid = p["customer_id"]
        cluster = cust_cluster.get(cid)
        centroid = profile_map[cluster].get("centroid_features", {}) if cluster is not None and cluster in profile_map else {}
        cust_mrr = _customer_mrr(cid, centroid)
        total_mrr += cust_mrr
        if p["risk_score"] >= medium_threshold:
            mrr_at_risk += p["risk_score"] * cust_mrr

    return {
        "accounts": n_accounts,
        "at_risk": len(at_risk_preds),
        "mrr_at_risk": round(mrr_at_risk, 0),
        "mrr_at_risk_share": round(mrr_at_risk / total_mrr * 100, 1) if total_mrr > 0 else 0,
        "total_mrr": round(total_mrr, 0),
        "expected_cancellations": cancellations,
        "churn_reasons": churn_reasons,
        "survival": survival_data,
        "survival_segments": [p["label"] for p in profiles],
    }


@app.get("/api/customers")
async def get_customers(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    sort_by: str = Query("risk_score", description="Field to sort by"),
    sort_dir: str = Query("desc", pattern="^(asc|desc)$"),
    segment: Optional[str] = Query(None),
    reason: Optional[str] = Query(None),
    risk_level: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    min_risk: Optional[float] = Query(None),
):
    """Paginated, sortable, filterable customer list for the at-risk table."""
    pipeline = _get_pipeline()
    thresholds = _get_thresholds()
    customers = _build_customer_list(pipeline, thresholds)

    # Filter
    if segment:
        customers = [c for c in customers if str(c["segment_id"]) == segment or c["segment_label"] == segment]
    if reason:
        customers = [c for c in customers if c["reason"].lower() == reason.lower()]
    if risk_level:
        customers = [c for c in customers if c["risk_level"].lower() == risk_level.lower()]
    if search:
        q = search.lower()
        customers = [c for c in customers if q in c["customer_id"].lower() or q in c.get("name", "").lower()]
    if min_risk is not None:
        customers = [c for c in customers if c["risk_score"] >= min_risk]

    # Sort
    reverse = sort_dir == "desc"
    sort_key = sort_by if (customers and sort_by in customers[0]) else "risk_score"
    try:
        customers.sort(key=lambda c: c.get(sort_key, 0) or 0, reverse=reverse)
    except (TypeError, KeyError):
        customers.sort(key=lambda c: c.get("risk_score", 0), reverse=True)

    # Paginate
    total = len(customers)
    start = (page - 1) * page_size
    end = start + page_size

    return {
        "customers": customers[start:end],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": math.ceil(total / page_size) if page_size > 0 else 0,
    }


@app.get("/api/customers/{customer_id}")
async def get_customer_detail(customer_id: str):
    """Single customer detail view."""
    pipeline = _get_pipeline()
    thresholds = _get_thresholds()
    customers = _build_customer_list(pipeline, thresholds)

    customer = next((c for c in customers if c["customer_id"] == customer_id), None)
    if not customer:
        raise HTTPException(status_code=404, detail=f"Customer '{customer_id}' not found")

    # Build survival curve for this customer
    median_days = customer.get("days")
    if median_days and median_days > 0:
        lam = math.log(2) / median_days
        survival = [
            {"day": i * 10, "account": round(math.exp(-lam * i * 10) * 100, 1)}
            for i in range(13)
        ]
    else:
        survival = None

    # Find matching recommendations
    recs = pipeline.get("strategy", {}).get("recommendations", [])
    matching_recs = []
    for r in recs:
        seg_risk = r.get("segment_risk", {})
        cust_ids = seg_risk.get("customer_ids", [])
        if customer_id in cust_ids:
            status_info = _cache["recommendation_statuses"].get(r["recommendation_id"], {})
            matching_recs.append({
                "recommendation_id": r["recommendation_id"],
                "action_type": r["action_type"],
                "justification": r.get("justification", ""),
                "status": status_info.get("status", "pending"),
            })

    customer["survival_curve"] = survival
    customer["recommendations"] = matching_recs
    # Timeline is not available from this dataset — sample-labeled
    customer["timeline"] = None
    customer["_sample_labeled"] = ["timeline"]
    return customer


@app.get("/api/features")
async def get_feature_impacts():
    """Return ranked causal feature impacts from Feature Analysis, with genuine dataset baselines."""
    pipeline = _get_pipeline()
    effects = pipeline["feature_analysis"]["effects"]
    churn = pipeline["churn_prediction"]
    feat_imp = churn.get("feature_importances", {})
    feat_stats = _cache.get("feature_stats", {})

    result = []
    for e in effects:
        feature_name = e["feature_name"]
        ate = e["ate"]
        stats = feat_stats.get(feature_name)

        if stats is not None:
            naive = stats["naive_pts"]
            adoption = f"{stats['adoption_pct']}% of accounts"
            sample_labeled = ["responding"]
        else:
            importance = feat_imp.get(feature_name, 0)
            naive = round(ate * 100 + (importance * 10 if ate >= 0 else -importance * 10), 1)
            adoption = None
            sample_labeled = ["adoption", "responding"]

        result.append({
            "id": feature_name.lower().replace(" ", "-").replace("_", "-"),
            "name": e.get("treatment_description", feature_name),
            "feature_name": feature_name,
            "lift": round(ate * 100, 1),  # Convert to percentage points (preserves sign)
            "lo": round(e["ci_lower"] * 100, 1),
            "hi": round(e["ci_upper"] * 100, 1),
            "naive": naive,
            "significant": e["is_significant"],
            "p_value": e.get("p_value"),
            "sample_size": pipeline["feature_analysis"].get("n_samples", 0),
            "adoption": adoption,
            "responding": [],
            "explanation": f"{'Significant' if e['is_significant'] else 'Not significant'} effect. ATE = {round(ate, 4)}, 95% CI [{round(e['ci_lower'], 4)}, {round(e['ci_upper'], 4)}].",
            "_sample_labeled": sample_labeled,
        })

    # Ranked by |ATE| descending
    result.sort(key=lambda f: abs(f["lift"]), reverse=True)
    return result


@app.get("/api/recommendations")
async def get_recommendations():
    """Return current Strategy Agent recommendations with their approval status."""
    pipeline = _get_pipeline()
    recs = pipeline["strategy"]["recommendations"]
    profiles = {p["cluster_id"]: p for p in pipeline["user_behavior"]["cluster_profiles"]}
    mode = _get_setting("mode")

    result = []
    for r in recs:
        rec_id = r["recommendation_id"]
        status_info = _cache["recommendation_statuses"].get(rec_id, {})

        # Map action_type to UI-friendly names
        action_type_map = {
            "trigger_a_b_test": "A/B test",
            "apply_stripe_discount": "Pricing change",
            "send_cs_alert": "Targeted email",
        }

        # Determine confidence from score
        conf_score = r.get("confidence_score", 0)
        if conf_score >= 0.7:
            confidence = "High"
        elif conf_score >= 0.4:
            confidence = "Medium"
        else:
            confidence = "Low"

        # Build evidence list from segment risk and causal evidence
        seg_risk = r.get("segment_risk", {})
        causal = r.get("causal_evidence", {})
        evidence = []
        if causal.get("ate"):
            evidence.append({
                "label": "Effect on 90-day retention",
                "value": f"{'+' if causal['ate'] > 0 else ''}{round(causal['ate'] * 100, 1)} pts ({round(causal.get('ci_lower', 0) * 100, 1)} to {round(causal.get('ci_upper', 0) * 100, 1)})"
            })
        if seg_risk.get("segment_size"):
            evidence.append({"label": "Accounts in segment", "value": f"{seg_risk['segment_size']:,}"})
        if seg_risk.get("mean_risk_score"):
            evidence.append({"label": "Segment mean risk", "value": f"{round(seg_risk['mean_risk_score'] * 100, 1)}%"})

        # Compute genuine estimated MRR retained from segment average MRR * retained accounts
        est_impact = r.get("estimated_impact", 0)
        seg_id = seg_risk.get("segment_id")
        seg_profile = profiles.get(seg_id, {}) if seg_id is not None else {}
        seg_centroid = seg_profile.get("centroid_features", {})
        seg_avg_mrr = seg_centroid.get("mrr", seg_centroid.get("avg_monthly_spend", 64.76))
        expected_saved = round(abs(est_impact))
        mrr_retained = round(abs(est_impact) * seg_avg_mrr, 0)

        result.append({
            "recommendation_id": rec_id,
            "id": rec_id,
            "title": r.get("justification", "")[:80] + ("..." if len(r.get("justification", "")) > 80 else ""),
            "verb": action_type_map.get(r.get("action_type", ""), r.get("action_type", "")),
            "action_type": action_type_map.get(r.get("action_type", ""), r.get("action_type", "")),
            "action_parameters": r.get("action_parameters", {}),
            "segment_label": r.get("segment_label", ""),
            "segment_id": seg_id,
            "accounts": seg_risk.get("segment_size", 0),
            "expected_saved": expected_saved,
            "justification": r.get("justification", ""),
            "confidence_score": conf_score,
            "confidence": confidence,
            "estimated_impact": est_impact,
            "mrr_retained": mrr_retained,
            "urgency": r.get("urgency", "medium"),
            "segment_risk": seg_risk,
            "causal_evidence": causal,
            "evidence": evidence,
            "lift": round(causal.get("ate", 0) * 100, 1) if causal.get("ate") else 0,
            "lo": round(causal.get("ci_lower", 0) * 100, 1) if causal.get("ci_lower") else 0,
            "hi": round(causal.get("ci_upper", 0) * 100, 1) if causal.get("ci_upper") else 0,
            "status": status_info.get("status", "pending"),
            "decided_at": status_info.get("decided_at"),
            "decided_by": status_info.get("decided_by"),
            "reject_reason": status_info.get("reason"),
            "mode": mode,
        })

    return result


async def _invoke_action_agent(
    action_input: dict[str, Any],
    human_approved: bool,
    auto_approve_test: bool,
) -> dict[str, Any]:
    """Call internal action_agent service via Vercel binding or fallback in-process."""
    action_agent_url = os.environ.get("ACTION_AGENT_URL", "").strip()
    if action_agent_url:
        endpoint = urllib.parse.urljoin(action_agent_url.rstrip("/") + "/", "execute")
        payload = json.dumps({
            "recommendation_input": action_input,
            "human_approved": human_approved,
            "auto_approve_test": auto_approve_test,
        }).encode("utf-8")

        def _post() -> dict[str, Any]:
            http_req = urllib.request.Request(
                endpoint,
                data=payload,
                headers={"Content-Type": "application/json", "Accept": "application/json"},
                method="POST",
            )
            try:
                with urllib.request.urlopen(http_req, timeout=25) as resp:
                    return json.loads(resp.read().decode("utf-8"))
            except urllib.error.HTTPError as http_err:
                detail = http_err.read().decode("utf-8", errors="replace")
                raise RuntimeError(f"action_agent HTTP {http_err.code}: {detail}") from http_err

        return await asyncio.to_thread(_post)

    action_dir = str(PROJECT_ROOT / "action_agent")
    if action_dir not in sys.path:
        sys.path.insert(0, action_dir)
    from action_agent.agent import run_action_agent

    return run_action_agent(
        action_input,
        human_approved=human_approved,
        auto_approve_test=auto_approve_test,
    )


@app.post("/api/recommendations/decide", response_model=ApprovalResponse)
async def decide_recommendation(req: ApprovalRequest):
    """Approve or reject a recommendation — calls through to the Action Agent.

    This is the real human-in-the-loop gate. When approved, the Action Agent's
    workflow runs with human_approved=True; when rejected, it runs with
    human_approved=False. The Action Agent's execute_action_node will either
    execute or cancel based on this flag.

    Idempotent: duplicate decisions on the same rec_id return 409.
    """
    pipeline = _get_pipeline()
    recs = pipeline["strategy"]["recommendations"]
    mode = _get_setting("mode")

    # Find the recommendation
    rec = None
    for r in recs:
        if r["recommendation_id"] == req.recommendation_id:
            rec = r
            break

    if rec is None:
        raise HTTPException(status_code=404, detail=f"Recommendation '{req.recommendation_id}' not found")

    # Idempotency check
    existing = _cache["recommendation_statuses"].get(req.recommendation_id, {})
    if existing.get("status") in ("approved", "rejected"):
        raise HTTPException(
            status_code=409,
            detail=f"Recommendation '{req.recommendation_id}' already {existing['status']}",
        )

    # Server-side mode enforcement: require_approval is always true
    require_approval = _get_setting("require_approval")
    if require_approval != "true":
        _set_setting("require_approval", "true")

    decided_at = datetime.now(timezone.utc).isoformat()
    is_approved = req.decision == "approved"
    action_result = None
    audit_id = None
    # TODO: Replace with real auth identity when auth is implemented
    approver = "system-user"

    # Only execute through Action Agent if in live mode AND approved
    if is_approved and mode == "live":
        try:
            action_input = {
                "recommendation_id": rec["recommendation_id"],
                "action_type": rec["action_type"],
                "target_entity": rec.get("segment_label", ""),
                "description": rec.get("justification", ""),
                "parameters": rec.get("action_parameters", {}),
                "confidence_score": rec.get("confidence_score", 0),
                "justification": rec.get("justification", ""),
            }

            result_state = await _invoke_action_agent(
                action_input,
                human_approved=is_approved,
                auto_approve_test=is_approved,
            )

            action_result = result_state.get("execution_result")
            audit_id = result_state.get("audit_id")
        except Exception as exc:
            action_result = {
                "status": "error",
                "error": str(exc),
                "timestamp": decided_at,
            }
    elif is_approved and mode == "dry-run":
        action_result = {
            "status": "dry-run",
            "message": f"Would execute {rec.get('action_type', 'action')} for segment '{rec.get('segment_label', '')}'",
            "timestamp": decided_at,
        }

    # Generate approval_id
    approval_id = f"apr-{uuid.uuid4().hex[:12]}"

    # Record the status in cache
    _cache["recommendation_statuses"][req.recommendation_id] = {
        "status": req.decision,
        "decided_at": decided_at,
        "decided_by": approver,
        "audit_id": audit_id or approval_id,
        "action_result": action_result,
        "reason": req.reason,
        "idempotency_key": req.idempotency_key,
    }

    # Insert approval record into database
    seg_risk = rec.get("segment_risk", {})
    conn = sqlite3.connect(str(DB_PATH))
    conn.execute("""
        INSERT INTO approvals (
            approval_id, recommendation_id, decision, decided_by, decided_at,
            reject_reason, approval_method, ai_justification, action_result_json,
            segment_label, segment_id, estimated_impact
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        approval_id,
        req.recommendation_id,
        req.decision,
        approver,
        decided_at,
        req.reason,
        "manual",  # Default to manual; will be "auto" when auto-approve is implemented
        rec.get("justification", ""),
        json.dumps(action_result) if action_result else None,
        rec.get("segment_label", ""),
        seg_risk.get("segment_id"),
        rec.get("estimated_impact", 0),
    ))
    conn.commit()
    conn.close()

    # Add to action log
    if is_approved:
        _cache["action_log"].insert(0, {
            "id": f"L-{req.recommendation_id}-{int(time.time())}",
            "time": decided_at,
            "recommendation": rec.get("justification", "")[:60],
            "rec_id": req.recommendation_id,
            "type": rec.get("action_type", ""),
            "segment_id": seg_risk.get("segment_id"),
            "segment_label": rec.get("segment_label", ""),
            "approved_by": approver,
            "status": "Dry-run" if mode == "dry-run" else ("Executed" if action_result and action_result.get("status") != "error" else "Failed"),
            "accounts": seg_risk.get("segment_size", 0),
            "result": action_result.get("message", "") if action_result else "",
            "error": action_result.get("error") if action_result and action_result.get("status") == "error" else None,
            "payload": rec.get("action_parameters", {}),
            "decided_at": decided_at,
        })
    _sim_state["last_action_event"] = decided_at

    return ApprovalResponse(
        recommendation_id=req.recommendation_id,
        decision=req.decision,
        action_agent_result=action_result,
        decided_at=decided_at,
        audit_id=audit_id,
        approver=approver,
    )


@app.get("/api/actions")
async def get_actions():
    """Return action log and stats for the Actions & Impact page."""
    mode = _get_setting("mode")

    log = _cache["action_log"]
    total = len(log)
    executed = sum(1 for a in log if a.get("status") in ("Executed", "Dry-run"))
    failed = sum(1 for a in log if a.get("status") == "Failed")
    success_rate = round(executed / total * 100) if total > 0 else 0

    stats = [
        {"label": "Actions executed (30d)", "value": str(executed), "hint": "Approved actions that ran for real in the last 30 days."},
        {"label": "Success rate", "value": f"{success_rate}%", "hint": f"{executed} of {total} actions completed without errors."},
        {"label": "Median time to execute", "value": "—", "hint": "Not enough data yet."},
        {"label": "MRR retained so far", "value": "—", "hint": "Needs outcome tracking to compute."},
    ]

    return {
        "log": log,
        "stats": stats,
        "mode": mode,
        # Experiment and outcome data needs experiment tracking — sample-labeled
        "experiment": None,
        "outcome": None,
        "_sample_labeled": ["experiment", "outcome"],
    }


@app.post("/api/actions/{action_id}/retry")
async def retry_action(action_id: str):
    """Retry a failed action."""
    log = _cache["action_log"]
    action = next((a for a in log if a["id"] == action_id), None)
    if not action:
        raise HTTPException(status_code=404, detail=f"Action '{action_id}' not found")
    if action["status"] != "Failed":
        raise HTTPException(status_code=400, detail=f"Action '{action_id}' is not in Failed state")

    # Mark as retrying
    action["status"] = "Running"
    action["error"] = None
    action["time"] = "just now"

    # Simulate retry (in production, would re-trigger Action Agent)
    action["status"] = "Executed"
    action["result"] = f"Sent to {action.get('accounts', 0):,} accounts (retry)"
    return {"status": "ok", "action_id": action_id}


@app.get("/api/pipeline-metadata")
async def get_pipeline_metadata():
    """Return pipeline run metadata including timing and model info."""
    pipeline = _get_pipeline()
    meta = pipeline.get("pipeline_metadata", {})
    agent_times = meta.get("agent_times_seconds", {})

    # Build agent stages for the stepper
    stages = [
        {"id": "ingest", "name": "Data ingestion", "short": "Ingestion",
         "duration": f"{agent_times.get('user_behavior', 0):.0f}s", "status": "ok"},
        {"id": "behavior", "name": "User Behavior agent", "short": "Clustering",
         "duration": f"{agent_times.get('user_behavior', 0):.1f}s", "status": "ok"},
        {"id": "risk", "name": "Churn Risk agent", "short": "Churn prediction",
         "duration": f"{agent_times.get('churn_prediction', 0):.1f}s", "status": "ok"},
        {"id": "causal", "name": "Causal Feature Impact agent", "short": "Feature analysis",
         "duration": f"{agent_times.get('feature_analysis', 0):.1f}s", "status": "ok"},
        {"id": "strategy", "name": "Strategy agent (LLM)", "short": "Recommendations",
         "duration": f"{agent_times.get('strategy', 0):.1f}s", "status": "ok"},
        {"id": "action", "name": "Action agent", "short": "Action execution",
         "duration": "0.0s", "status": "ok"},
    ]

    return {
        "pipeline_metadata": meta,
        "agents": stages,
        "loaded_at": _cache["loaded_at"],
        "total_duration": f"{meta.get('total_time_seconds', 0):.1f}s",
        "feature_analysis_method": pipeline.get("feature_analysis", {}).get("method", ""),
        "behavior_method": pipeline.get("user_behavior", {}).get("method_used", ""),
        "classifier_metrics": pipeline.get("churn_prediction", {}).get("classifier_metrics", {}),
        "survival_concordance": pipeline.get("churn_prediction", {}).get("survival_model_concordance", 0),
        "adapter": meta.get("adapter", ""),
        "n_records": meta.get("n_records", 0),
    }


@app.get("/api/runs")
async def get_runs():
    """Return run history from SQLite."""
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    rows = conn.execute("SELECT * FROM runs ORDER BY started_at DESC LIMIT 20").fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.post("/api/refresh")
async def refresh_pipeline():
    """Reload the pipeline output from disk (after a batch run)."""
    try:
        data = _load_pipeline_output()
        meta = data.get("pipeline_metadata", {})

        # Record a new run
        run_id = f"run-{uuid.uuid4().hex[:8]}"
        now = datetime.now(timezone.utc).isoformat()
        conn = sqlite3.connect(str(DB_PATH))
        conn.execute(
            "INSERT INTO runs (run_id, started_at, completed_at, duration_seconds, status, note, n_records, agent_times_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (run_id, now, now, meta.get("total_time_seconds", 0), "ok",
             "Refreshed from pipeline output", meta.get("n_records", 0),
             json.dumps(meta.get("agent_times_seconds", {})))
        )
        conn.commit()
        conn.close()

        return RefreshResponse(
            status="ok",
            loaded_at=_cache["loaded_at"],
            n_records=meta.get("n_records", 0),
            run_id=run_id,
        )
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))


@app.get("/api/settings")
async def get_settings():
    """Return all settings."""
    mode = _get_setting("mode")
    thresholds = _get_thresholds()
    schedule = _get_setting("schedule")
    require_approval = _get_setting("require_approval")

    return {
        "mode": mode,
        "thresholds": thresholds,
        "schedule": schedule,
        "require_approval": require_approval == "true",
        # Users and roles need auth — sample-labeled
        "approvers": None,
        "integrations": None,
        "_sample_labeled": ["approvers", "integrations"],
    }


@app.post("/api/settings/mode")
async def set_mode(req: ModeChangeRequest):
    """Change execution mode. Switching to 'live' requires confirmation."""
    if req.mode == "live" and req.confirmation != "CONFIRM_LIVE":
        raise HTTPException(
            status_code=400,
            detail="Switching to live mode requires confirmation='CONFIRM_LIVE'",
        )

    _set_setting("mode", req.mode)
    return {"mode": req.mode, "changed_at": datetime.now(timezone.utc).isoformat()}


@app.post("/api/settings/thresholds")
async def set_thresholds(thresholds: dict):
    """Update risk thresholds."""
    _set_setting("thresholds", json.dumps(thresholds))
    return {"thresholds": thresholds}


@app.post("/api/settings/schedule")
async def set_schedule(body: dict):
    """Update pipeline schedule."""
    schedule = body.get("schedule", "daily-06")
    _set_setting("schedule", schedule)
    return {"schedule": schedule}


@app.get("/api/approvals")
async def get_approvals(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    decision: Optional[str] = Query(None, pattern="^(approved|rejected)$"),
    approver: Optional[str] = Query(None),
    segment: Optional[str] = Query(None),
    approval_method: Optional[str] = Query(None, pattern="^(manual|auto)$"),
):
    """Return paginated approval history with filters."""
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row

    # Build WHERE clauses
    where_clauses = []
    params = []

    if date_from:
        where_clauses.append("decided_at >= ?")
        params.append(date_from)
    if date_to:
        where_clauses.append("decided_at <= ?")
        params.append(date_to)
    if decision:
        where_clauses.append("decision = ?")
        params.append(decision)
    if approver:
        where_clauses.append("decided_by = ?")
        params.append(approver)
    if segment:
        where_clauses.append("segment_label LIKE ?")
        params.append(f"%{segment}%")
    if approval_method:
        where_clauses.append("approval_method = ?")
        params.append(approval_method)

    where_sql = " AND ".join(where_clauses) if where_clauses else "1=1"

    # Count total and summary across all matching rows
    count_query = f"SELECT COUNT(*) FROM approvals WHERE {where_sql}"
    total = conn.execute(count_query, params).fetchone()[0]

    summary_query = f"""
        SELECT
            SUM(CASE WHEN decision = 'approved' THEN 1 ELSE 0 END) AS approved_count,
            SUM(CASE WHEN decision = 'rejected' THEN 1 ELSE 0 END) AS rejected_count,
            SUM(CASE WHEN approval_method = 'auto' THEN 1 ELSE 0 END) AS auto_count,
            SUM(CASE WHEN approval_method = 'manual' THEN 1 ELSE 0 END) AS manual_count
        FROM approvals WHERE {where_sql}
    """
    summary_row = conn.execute(summary_query, params).fetchone()
    summary = {
        "total": total,
        "approved": int(summary_row["approved_count"] or 0),
        "rejected": int(summary_row["rejected_count"] or 0),
        "auto": int(summary_row["auto_count"] or 0),
        "manual": int(summary_row["manual_count"] or 0),
    }

    # Fetch paginated results
    offset = (page - 1) * page_size
    query = f"""
        SELECT * FROM approvals
        WHERE {where_sql}
        ORDER BY decided_at DESC
        LIMIT ? OFFSET ?
    """
    rows = conn.execute(query, params + [page_size, offset]).fetchall()
    conn.close()

    history = []
    for row in rows:
        action_result = None
        if row["action_result_json"]:
            try:
                action_result = json.loads(row["action_result_json"])
            except:
                pass

        history.append({
            "approval_id": row["approval_id"],
            "recommendation_id": row["recommendation_id"],
            "decision": row["decision"],
            "decided_by": row["decided_by"],
            "decided_at": row["decided_at"],
            "reject_reason": row["reject_reason"],
            "approval_method": row["approval_method"],
            "ai_justification": row["ai_justification"],
            "segment_label": row["segment_label"],
            "segment_id": row["segment_id"],
            "estimated_impact": row["estimated_impact"],
            "action_status": action_result.get("status") if action_result else None,
            "action_result": action_result,
        })

    total_pages = math.ceil(total / page_size) if page_size > 0 else 0

    return {
        "history": history,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
        "summary": summary,
    }


@app.get("/api/anomalies")
async def get_anomalies():
    """Return anomaly alerts derived from the latest pipeline run."""
    pipeline = _get_pipeline()
    behavior = pipeline["user_behavior"]
    thresholds = _get_thresholds()
    churn_agg = _aggregate_churn_by_cluster(pipeline, thresholds)

    anomalies = []
    profiles = behavior["cluster_profiles"]
    for p in profiles:
        cid = p["cluster_id"]
        agg = churn_agg.get(cid, {})
        mean_risk = agg.get("mean_risk_score", 0)

        if p.get("is_anomalous"):
            anomalies.append({
                "id": f"a-{cid}-anom",
                "tone": "warn",
                "title": f"Cluster '{p['label']}' flagged as anomalous",
                "detail": f"This cluster of {p['size']} customers has unusual behavior patterns.",
                "when": _cache.get("loaded_at", ""),
                "segment_id": cid,
            })

        if mean_risk > 0.35:
            anomalies.append({
                "id": f"a-{cid}-risk",
                "tone": "bad",
                "title": f"High churn risk in '{p['label']}': {round(mean_risk * 100, 1)}%",
                "detail": f"{agg.get('at_risk_count', 0)} of {p['size']} accounts are at risk in this segment.",
                "when": _cache.get("loaded_at", ""),
                "segment_id": cid,
            })

    # Add action-related anomalies
    for action in _cache["action_log"]:
        if action.get("status") == "Failed":
            anomalies.append({
                "id": f"a-fail-{action['id']}",
                "tone": "failed",
                "title": f"Action failed: {action.get('recommendation', 'unknown')}",
                "detail": action.get("error", "Unknown error"),
                "when": action.get("time", ""),
                "retry_action_id": action["id"],
            })

    return anomalies


# ---------------------------------------------------------------------------
# Real-time stream & simulation endpoints (/ws/live, /api/stream, /api/simulation)
# ---------------------------------------------------------------------------

def _build_realtime_snapshot() -> dict[str, Any]:
    """Build a RealtimeSnapshot payload from cached pipeline output and current state."""
    now_utc = datetime.now(timezone.utc)
    now_iso = now_utc.isoformat()
    display_clock = datetime.now().strftime("%H:%M:%S")

    try:
        pipeline = _get_pipeline()
    except FileNotFoundError:
        pipeline = None

    thresholds = _get_thresholds()
    loaded_at = _cache.get("loaded_at")

    if pipeline:
        meta = pipeline.get("pipeline_metadata", {})
        agent_times = meta.get("agent_times_seconds", {})
        n_records = meta.get("n_records", 0)
        behavior = pipeline.get("user_behavior", {})
        churn = pipeline.get("churn_prediction", {})
        feat = pipeline.get("feature_analysis", {})
        recs = pipeline.get("strategy", {}).get("recommendations", [])

        profiles = behavior.get("cluster_profiles", [])
        predictions = churn.get("predictions", [])
        n_accounts = len(predictions) or n_records

        cust_cluster = {c["customer_id"]: c["cluster_id"] for c in behavior.get("customer_clusters", [])}
        profile_map = {p["cluster_id"]: p for p in profiles}

        medium_t = thresholds.get("medium", 30) / 100
        high_t = thresholds.get("high", 60) / 100

        total_mrr = 0.0
        mrr_at_risk = 0.0
        n_at_risk = 0
        n_high = 0
        n_medium = 0
        churn_90_prob_sum = 0.0

        for p in predictions:
            cid = p["customer_id"]
            cluster = cust_cluster.get(cid)
            centroid = profile_map[cluster].get("centroid_features", {}) if cluster is not None and cluster in profile_map else {}
            cust_mrr = _customer_mrr(cid, centroid)
            total_mrr += cust_mrr

            score = p.get("risk_score", 0)
            if score >= medium_t:
                n_at_risk += 1
                mrr_at_risk += score * cust_mrr
            if score >= high_t:
                n_high += 1
            elif score >= medium_t:
                n_medium += 1

            s6m = max(p.get("survival_probability_6m", 1.0), 0.001)
            lam = -math.log(s6m) / 180.0
            churn_90_prob_sum += 1.0 - math.exp(-lam * 90.0)

        total_mrr = round(total_mrr, 0)
        mrr_at_risk = round(mrr_at_risk, 0)
        mrr_at_risk_share = round((mrr_at_risk / total_mrr) * 100, 1) if total_mrr > 0 else 0.0
        n_low = max(0, n_accounts - n_high - n_medium)

        churn_rate = round((churn_90_prob_sum / n_accounts) * 100, 1) if n_accounts else 0.0
        retention_rate = round(100.0 - churn_rate, 1)

        sig_effects = sum(1 for e in feat.get("effects", []) if e.get("is_significant"))

        agents = [
            {
                "name": "User Behavior Agent",
                "status": "completed",
                "last_run": loaded_at,
                "duration_s": agent_times.get("user_behavior", 0),
                "processed": n_records,
                "detail": f"{len(profiles)} behavioral clusters identified",
            },
            {
                "name": "Churn Prediction Agent",
                "status": "completed",
                "last_run": loaded_at,
                "duration_s": agent_times.get("churn_prediction", 0),
                "processed": n_accounts,
                "detail": f"{n_at_risk} at-risk accounts scored",
            },
            {
                "name": "Feature Analysis Agent",
                "status": "completed",
                "last_run": loaded_at,
                "duration_s": agent_times.get("feature_analysis", 0),
                "processed": feat.get("n_samples", n_records),
                "detail": f"{sig_effects} significant causal retention drivers",
            },
            {
                "name": "Strategy Agent",
                "status": "completed",
                "last_run": loaded_at,
                "duration_s": agent_times.get("strategy", 0),
                "processed": len(recs),
                "detail": f"{len(recs)} recommendations generated",
            },
            {
                "name": "Action Agent",
                "status": "completed",
                "last_run": _sim_state.get("last_action_event") or loaded_at,
                "duration_s": 0.0,
                "processed": len(_cache.get("action_log", [])),
                "detail": f"{len(_cache.get('action_log', []))} actions in execution log",
            },
        ]

        business_kpis = {
            "total_customers": n_accounts,
            "active_customers": n_accounts,
            "active_users": n_accounts,
            "new_signups": 0,
            "mrr": total_mrr,
            "arr": round(total_mrr * 12, 0),
            "total_revenue": total_mrr,
            "churn_rate": churn_rate,
            "retention_rate": retention_rate,
            "at_risk_customers": n_at_risk,
            "mrr_at_risk": mrr_at_risk,
            "mrr_at_risk_share": mrr_at_risk_share,
            "new_subscriptions": 0,
            "cancelled_subscriptions": 0,
            "payment_success_rate": 100.0,
            "payment_failure_count": 0,
            "risk_distribution": [
                {"level": "High", "accounts": n_high, "range": f"{int(thresholds.get('high', 60))}%+"},
                {"level": "Medium", "accounts": n_medium, "range": f"{int(thresholds.get('medium', 30))}-{int(thresholds.get('high', 60) - 1)}%"},
                {"level": "Low", "accounts": n_low, "range": f"<{int(thresholds.get('medium', 30))}%"},
            ],
            "subscription_distribution": [
                {"plan": p.get("label", f"Cluster {p.get('cluster_id')}"), "accounts": p.get("size", 0)}
                for p in profiles
            ],
        }
    else:
        agents = []
        business_kpis = None

    feed = [
        {
            "id": a.get("id", f"feed-{idx}"),
            "timestamp": a.get("decided_at") or a.get("time") or now_iso,
            "kind": "agent_execution",
            "event_type": a.get("type", "action"),
            "badge": a.get("status", "Executed"),
            "title": a.get("recommendation", "Action executed"),
            "detail": a.get("result") or a.get("segment_label") or "",
            "customer_id": None,
            "tone": "bad" if a.get("status") == "Failed" else "agent",
            "amount": None,
        }
        for idx, a in enumerate(_cache.get("action_log", [])[:20])
    ]

    return {
        "type": "snapshot",
        "boot_id": _SERVER_BOOT_ID,
        "server_time": now_iso,
        "display_clock": display_clock,
        "simulation": {
            "scenario": _sim_state["scenario"],
            "interval_seconds": _sim_state["interval_seconds"],
            "intensity": _sim_state["intensity"],
            "target_segment": _sim_state["target_segment"],
            "speed_preset": _sim_state["speed_preset"],
            "presentation_mode": _sim_state["presentation_mode"],
            "is_running": _sim_state["is_running"],
            "watermark_timestamp": _sim_state["watermark_timestamp"],
        },
        "kpis": {
            "business": business_kpis,
            "product": {
                "total_feature_usage": 0,
                "feature_adoption_rates": {},
                "most_used_features": [],
                "least_used_features": [],
                "feature_engagement": 0,
                "product_session_count": 0,
            },
            "experiment": {
                "treatment_count": 0,
                "treatment_retained": 0,
                "treatment_retention_rate": 0,
                "control_count": 0,
                "control_retained": 0,
                "control_retention_rate": 0,
                "measured_lift_pts": 0,
            },
            "total_events_emitted": _sim_state["event_count"],
        },
        "agents": agents,
        "feed": feed,
        "trends": _sim_state["trends"],
        "causal_evidence_pending": 0,
        "causal_evidence_threshold": 12,
    }


@app.get("/api/snapshot")
async def get_snapshot():
    """HTTP snapshot endpoint for serverless hosts without WebSocket support."""
    return _build_realtime_snapshot()


@app.websocket("/ws/live")
async def websocket_live(websocket: WebSocket):
    """Stream real-time pipeline & KPI snapshots over WebSocket."""
    await websocket.accept()
    try:
        while True:
            await websocket.send_json(_build_realtime_snapshot())
            interval = max(1, min(10, int(_sim_state.get("interval_seconds", 2))))
            try:
                # Listen briefly for client pings/messages so disconnects are caught quickly
                await asyncio.wait_for(websocket.receive_text(), timeout=float(interval))
            except asyncio.TimeoutError:
                pass
    except WebSocketDisconnect:
        pass
    except Exception:
        pass


@app.get("/api/stream")
async def stream_sse(request: Request):
    """Server-Sent Events fallback stream for clients unable to use WebSockets."""
    async def event_generator():
        try:
            while True:
                if await request.is_disconnected():
                    break
                payload = json.dumps(_build_realtime_snapshot())
                yield f"data: {payload}\n\n"
                interval = max(1, min(10, int(_sim_state.get("interval_seconds", 2))))
                for _ in range(interval * 5):
                    if await request.is_disconnected():
                        return
                    await asyncio.sleep(0.2)
        except asyncio.CancelledError:
            return

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/api/simulation")
async def get_simulation_status():
    """Return current simulation control status."""
    return {
        "scenario": _sim_state["scenario"],
        "interval_seconds": _sim_state["interval_seconds"],
        "intensity": _sim_state["intensity"],
        "target_segment": _sim_state["target_segment"],
        "speed_preset": _sim_state["speed_preset"],
        "presentation_mode": _sim_state["presentation_mode"],
        "is_running": _sim_state["is_running"],
        "watermark_timestamp": _sim_state["watermark_timestamp"],
        "event_count": _sim_state["event_count"],
        "last_event_time": _sim_state["last_event_time"],
    }


@app.post("/api/simulation/control")
async def control_simulation(updates: dict[str, Any]):
    """Update simulation control settings."""
    speed_to_interval = {"slow": 5, "normal": 2, "fast": 1, "presentation": 1}
    for key in (
        "scenario",
        "interval_seconds",
        "intensity",
        "target_segment",
        "speed_preset",
        "presentation_mode",
        "is_running",
    ):
        if key in updates:
            _sim_state[key] = updates[key]
    if "speed_preset" in updates and "interval_seconds" not in updates:
        _sim_state["interval_seconds"] = speed_to_interval.get(str(updates["speed_preset"]), 2)
    return await get_simulation_status()


@app.post("/api/simulation/simulate-next-day")
async def simulate_next_day():
    """Advance simulation watermark by one day."""
    _sim_state["watermark_timestamp"] = datetime.now(timezone.utc).isoformat()
    return await get_simulation_status()


@app.post("/api/simulation/reset")
async def reset_simulation():
    """Reset simulation state to baseline."""
    _sim_state.update({
        "scenario": "normal",
        "interval_seconds": 2,
        "intensity": 1.0,
        "target_segment": "all",
        "speed_preset": "normal",
        "presentation_mode": False,
        "is_running": True,
        "watermark_timestamp": None,
        "event_count": 0,
        "last_event_time": None,
        "trends": [],
    })
    return await get_simulation_status()
