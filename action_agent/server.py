"""Internal FastAPI service entrypoint for the Action Agent Vercel Service.

Kept internal (not exposed in top-level vercel.json rewrites) and invoked by the
main BI Engine backend service (`app`) via Vercel service binding `ACTION_AGENT_URL`.
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any, Union

from fastapi import FastAPI
from pydantic import BaseModel

_SERVICE_DIR = Path(__file__).resolve().parent
if str(_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(_SERVICE_DIR))

from agent import run_action_agent  # noqa: E402
from config import settings  # noqa: E402


class ExecuteActionRequest(BaseModel):
    """Payload sent by the BI Engine API service to execute an approved action."""

    recommendation_input: Union[dict[str, Any], str]
    human_approved: bool = True
    auto_approve_test: bool = True


app = FastAPI(
    title="Autonomous SaaS Action Agent Service",
    description="Internal microservice executing approved retention actions with audit logging.",
    version="1.0.0",
)


@app.get("/health")
async def health() -> dict[str, Any]:
    """Liveness endpoint for internal service checks."""
    return {
        "status": "ok",
        "service": "action_agent",
        "audit_log_file": str(settings.AUDIT_LOG_FILE),
    }


@app.post("/execute")
async def execute_action(req: ExecuteActionRequest) -> dict[str, Any]:
    """Run the Action Agent LangGraph workflow for a recommendation payload."""
    result_state = run_action_agent(
        req.recommendation_input,
        human_approved=req.human_approved,
        auto_approve_test=req.auto_approve_test,
    )
    return {
        "execution_result": result_state.get("execution_result"),
        "audit_id": result_state.get("audit_id"),
        "action_type": result_state.get("action_type"),
        "is_high_risk": result_state.get("is_high_risk"),
        "error": result_state.get("error"),
    }
