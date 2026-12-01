from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Dict, List, Optional
import joblib
import pandas as pd
from fastapi import FastAPI, Header, HTTPException, status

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

REPO_ROOT = Path(__file__).resolve().parents[2]
MODELS_ROOT = REPO_ROOT / "ml" / "models"
PRODUCTION_STATUS_PATH = MODELS_ROOT / "production_status.json"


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


def _get_internal_secret() -> str:
    return os.environ.get(
        "ML_INTERNAL_SECRET",
        "dev_internal_ml_secret_phase12_chess_hero_2026",
    )


def create_app() -> FastAPI:
    app = FastAPI(
        title="Chess Hero Explainable ML Service",
        version="1.0.0",
        docs_url=None,
        redoc_url=None,
    )
    state = _LoadedModelState()
    state.load()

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
        if x_internal_ml_secret != _get_internal_secret():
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
