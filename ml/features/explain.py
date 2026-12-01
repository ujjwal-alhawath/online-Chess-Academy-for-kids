from __future__ import annotations

from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd
import shap

from ml.features.schema import FEATURE_HUMAN_LABELS, ML_FEATURE_KEYS


def _extract_positive_class_shap(raw_shap: Any, n_samples: int, n_features: int) -> np.ndarray:
    """Normalize shap_values return shapes across SHAP/sklearn versions to (n_samples, n_features)."""
    if isinstance(raw_shap, list):
        arr = np.asarray(raw_shap[1] if len(raw_shap) > 1 else raw_shap[0], dtype=float)
        return arr.reshape(n_samples, n_features)
    arr = np.asarray(raw_shap, dtype=float)
    if arr.ndim == 3:
        # shape (n_samples, n_features, 2)
        idx = 1 if arr.shape[2] > 1 else 0
        return arr[:, :, idx]
    return arr.reshape(n_samples, n_features)


def extract_fold_estimators(calibrated_model: Any) -> List[Any]:
    """Return underlying estimators from a CalibratedClassifierCV or single estimator."""
    if hasattr(calibrated_model, "calibrated_classifiers_"):
        return [cc.estimator for cc in calibrated_model.calibrated_classifiers_]
    return [calibrated_model]


def build_tree_explainers(calibrated_rf: Any) -> List[shap.TreeExplainer]:
    estimators = extract_fold_estimators(calibrated_rf)
    return [shap.TreeExplainer(est) for est in estimators]


def compute_rf_shap_matrix(
    calibrated_rf: Any,
    x_df: pd.DataFrame,
    explainers: Optional[List[shap.TreeExplainer]] = None,
) -> np.ndarray:
    """Average class-1 SHAP attributions across the calibrated RF ensemble folds."""
    active_explainers = explainers or build_tree_explainers(calibrated_rf)
    n_samples, n_features = x_df.shape
    fold_matrices = [
        _extract_positive_class_shap(exp.shap_values(x_df), n_samples, n_features)
        for exp in active_explainers
    ]
    return np.mean(fold_matrices, axis=0)


def compute_lr_contributions(calibrated_lr_pipeline: Any, x_df: pd.DataFrame) -> np.ndarray:
    """Compute exact standardized log-odds feature contributions for calibrated LR pipeline(s)."""
    estimators = extract_fold_estimators(calibrated_lr_pipeline)
    per_fold: List[np.ndarray] = []
    x_arr = x_df.to_numpy(dtype=float)

    for est in estimators:
        if hasattr(est, "named_steps"):
            scaler = est.named_steps.get("scaler")
            clf = est.named_steps.get("clf")
            x_scaled = scaler.transform(x_df) if scaler is not None else x_arr
            coef = np.asarray(clf.coef_[0], dtype=float)
        else:
            x_scaled = x_arr
            coef = np.asarray(est.coef_[0], dtype=float)
        per_fold.append(x_scaled * coef)

    return np.mean(per_fold, axis=0)


def build_top_factors(
    contributions_row: np.ndarray,
    feature_row: Dict[str, float],
    max_per_direction: int = 3,
    total_limit: int = 5,
) -> List[Dict[str, Any]]:
    """Select top balanced risk-increasing and risk-decreasing human-readable factors."""
    paired = []
    for idx, key in enumerate(ML_FEATURE_KEYS):
        val = float(contributions_row[idx])
        if abs(val) < 1e-4:
            continue
        paired.append(
            {
                "feature": key,
                "label": FEATURE_HUMAN_LABELS.get(key, key),
                "direction": "INCREASES_RISK" if val > 0 else "DECREASES_RISK",
                "contribution": round(val, 4),
                "absContribution": abs(val),
                "value": round(float(feature_row[key]), 3),
            }
        )

    paired.sort(key=lambda item: item["absContribution"], reverse=True)
    increases = [p for p in paired if p["direction"] == "INCREASES_RISK"][:max_per_direction]
    decreases = [p for p in paired if p["direction"] == "DECREASES_RISK"][:max_per_direction]

    merged = increases + decreases
    merged.sort(key=lambda item: item["absContribution"], reverse=True)
    result = merged[:total_limit]
    for item in result:
        item.pop("absContribution", None)
    return result


def get_standardized_lr_coefs(calibrated_lr_pipeline: Any) -> Dict[str, float]:
    estimators = extract_fold_estimators(calibrated_lr_pipeline)
    coefs = []
    for est in estimators:
        clf = est.named_steps["clf"] if hasattr(est, "named_steps") else est
        coefs.append(np.asarray(clf.coef_[0], dtype=float))
    mean_coef = np.mean(coefs, axis=0)
    return {key: round(float(mean_coef[i]), 4) for i, key in enumerate(ML_FEATURE_KEYS)}
