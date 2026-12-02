from __future__ import annotations

import hmac
import json
import logging
import os
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional
import joblib
import pandas as pd
from fastapi import FastAPI, Header, HTTPException, Request, status
from fastapi.responses import JSONResponse

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from ml.features.explain import (
    build_top_factors,
    build_tree_explainers,
    compute_lr_contributions,
    compute_rf_shap_matrix,
)
from ml.features.schema import (
    ML_FEATURE_KEYS,
    ML_FEATURE_VERSION,
    PredictLearningRiskRequest,
    PredictLearningRiskResponse,
)

MODELS_ROOT = REPO_ROOT / "ml" / "models"
PRODUCTION_STATUS_PATH = MODELS_ROOT / "production_status.json"
DEFAULT_DEV_SECRET = "dev_internal_ml_secret_phase12_chess_hero_2026"

logger = logging.getLogger("chess_hero_ml")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(message)s"))
    logger.addHandler(handler)
logger.setLevel(logging.INFO)


class _LoadedModelState:
    def __init__(self) -> None:
        self.ready: bool = False
        self.reason: str = "INSUFFICIENT_DATA"
        self.model_version: Optional[str] = None
        self.model_type: Optional[str] = None
        self.training_origin: Optional[str] = None
        self.is_synthetic: bool = False
        self.model: Any = None
        self.rf_explainers: Optional[List[Any]] = None

    def load(self) -> None:
        override_dir = os.environ.get("ML_MODEL_DIR", "").strip()
        target_dir: Optional[Path] = None

        if override_dir:
            candidate = Path(override_dir)
            if not candidate.is_absolute():
                candidate = REPO_ROOT / candidate
            if (candidate / "model_bundle.joblib").exists():
                target_dir = candidate
            else:
                self.reason = f"OVERRIDE_MODEL_MISSING:{candidate.name}"
        elif PRODUCTION_STATUS_PATH.exists():
            status_doc = json.loads(PRODUCTION_STATUS_PATH.read_text(encoding="utf-8"))
            if status_doc.get("status") == "READY" and status_doc.get("activeModelVersion"):
                candidate = MODELS_ROOT / str(status_doc["activeModelVersion"])
                if (candidate / "model_bundle.joblib").exists():
                    target_dir = candidate
                else:
                    self.reason = "PRODUCTION_BUNDLE_NOT_FOUND"
            else:
                self.reason = str(status_doc.get("reason", "INSUFFICIENT_DATA"))
        else:
            self.reason = "MODEL_NOT_TRAINED"

        if target_dir is None:
            self.ready = False
            self.model = None
            self.rf_explainers = None
            return

        bundle: Dict[str, Any] = joblib.load(target_dir / "model_bundle.joblib")
        self.ready = True
        self.reason = "MODEL_LOADED"
        self.model_version = str(bundle["modelVersion"])
        self.model_type = str(bundle["modelType"])
        self.training_origin = str(bundle.get("trainingOrigin", "UNKNOWN"))
        self.is_synthetic = bool(bundle.get("isSynthetic", False))
        self.model = bundle["model"]
        self.rf_explainers = (
            build_tree_explainers(self.model) if self.model_type == "random_forest" else None
        )


def _is_production_env() -> bool:
    return (
        os.environ.get("NODE_ENV", "").lower() == "production"
        or os.environ.get("ENVIRONMENT", "").lower() == "production"
    )


def _get_internal_secret() -> str:
    secret = os.environ.get("ML_INTERNAL_SECRET", "").strip()
    if _is_production_env():
        if not secret or len(secret) < 24 or secret == DEFAULT_DEV_SECRET:
            raise RuntimeError(
                "ML_INTERNAL_SECRET must be set to a strong (>=24 char) non-default secret in production."
            )
        return secret
    return secret or DEFAULT_DEV_SECRET


def create_app() -> FastAPI:
    expected_secret = _get_internal_secret()

    app = FastAPI(
        title="Chess Hero Explainable ML Service",
        version="1.0.0",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    state = _LoadedModelState()
    state.load()

    @app.middleware("http")
    async def require_internal_secret_middleware(request: Request, call_next):
        if request.url.path.startswith("/internal/"):
            secret_hdr = request.headers.get("x-internal-ml-secret")
            if not secret_hdr:
                return JSONResponse(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    content={"detail": "Missing internal ML authentication secret"},
                )
            if not hmac.compare_digest(secret_hdr, expected_secret):
                return JSONResponse(
                    status_code=status.HTTP_403_FORBIDDEN,
                    content={"detail": "Invalid internal ML authentication secret"},
                )
        return await call_next(request)

    @app.exception_handler(Exception)
    async def safe_unhandled_exception_handler(_req: Request, exc: Exception) -> JSONResponse:
        logger.error(
            json.dumps(
                {
                    "service": "chess-hero-ml",
                    "level": "ERROR",
                    "errorType": type(exc).__name__,
                    "message": "Unhandled ML inference error",
                }
            )
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "Internal prediction error"},
        )

    @app.get("/health")
    def health() -> Dict[str, Any]:
        return {
            "status": "ok" if state.ready else "not_ready",
            "modelReady": state.ready,
            "reason": state.reason,
            "modelVersion": state.model_version,
            "modelType": state.model_type,
            "featureVersion": ML_FEATURE_VERSION,
            "trainingOrigin": state.training_origin,
            "isSynthetic": state.is_synthetic,
        }

    @app.post(
        "/internal/predict/learning-risk",
        response_model=PredictLearningRiskResponse,
    )
    def predict_learning_risk(
        payload: PredictLearningRiskRequest,
        x_internal_ml_secret: Optional[str] = Header(default=None),
    ) -> PredictLearningRiskResponse:
        if not x_internal_ml_secret:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Missing internal ML authentication secret",
            )
        if not hmac.compare_digest(x_internal_ml_secret, expected_secret):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid internal ML authentication secret",
            )

        if not state.ready or state.model is None:
            return PredictLearningRiskResponse(
                predictionStatus="NOT_READY",
                reason=state.reason,
                modelVersion=None,
                featureVersion=ML_FEATURE_VERSION,
                trainingOrigin=None,
                probability=None,
                riskLevel=None,
                predictionLabel=None,
                topFactors=[],
            )

        ordered_values = payload.features.to_ordered_list()
        x_df = pd.DataFrame([ordered_values], columns=ML_FEATURE_KEYS)
        prob = float(state.model.predict_proba(x_df)[0, 1])

        if prob >= payload.highThreshold:
            risk_level = "HIGH"
            pred_label = "ELEVATED_STRUGGLE_RISK"
        elif prob >= payload.moderateThreshold:
            risk_level = "MODERATE"
            pred_label = "MODERATE_CHALLENGE"
        else:
            risk_level = "LOW"
            pred_label = "READY"

        if state.model_type == "random_forest":
            contrib_row = compute_rf_shap_matrix(
                state.model,
                x_df,
                explainers=state.rf_explainers,
            )[0]
        else:
            contrib_row = compute_lr_contributions(state.model, x_df)[0]

        feature_dict = payload.features.model_dump()
        top_factors = build_top_factors(contrib_row, feature_dict)

        return PredictLearningRiskResponse(
            predictionStatus="READY",
            reason=state.reason,
            modelVersion=state.model_version,
            featureVersion=ML_FEATURE_VERSION,
            trainingOrigin=state.training_origin,
            probability=round(prob, 4),
            riskLevel=risk_level,
            predictionLabel=pred_label,
            topFactors=top_factors,
        )

    return app


app = create_app()
