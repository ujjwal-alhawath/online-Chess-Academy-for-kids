from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Tuple

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, recall_score, roc_auc_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from ml.features.explain import (
    compute_lr_contributions,
    compute_rf_shap_matrix,
    get_standardized_lr_coefs,
)
from ml.features.schema import (
    ML_FEATURE_KEYS,
    ML_FEATURE_VERSION,
    ML_MIN_PRODUCTION_TRAINING_ROWS,
)
from ml.training.synthetic import SYNTHETIC_ORIGIN_TAG, generate_synthetic_pipeline_dataset

REAL_DATASET_PATH = REPO_ROOT / "ml" / "datasets" / "real_learning_risk_dataset.json"
SYNTHETIC_DATASET_PATH = REPO_ROOT / "ml" / "datasets" / "synthetic_pipeline_test_dataset.json"
MODELS_ROOT = REPO_ROOT / "ml" / "models"
PRODUCTION_STATUS_PATH = MODELS_ROOT / "production_status.json"


def _write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def _chronological_split(
    rows: List[Dict[str, Any]]
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
    # Deduplicate cleanly by rowId, then strictly sort by eventTimestamp ascending
    seen = set()
    unique_rows = []
    for r in rows:
        rid = r.get("rowId")
        if rid and rid in seen:
            continue
        if rid:
            seen.add(rid)
        unique_rows.append(r)

    unique_rows.sort(key=lambda r: (r["eventTimestamp"], r.get("rowId", "")))

    n = len(unique_rows)
    train_end = max(1, int(n * 0.60))
    val_end = max(train_end + 1, int(n * 0.80))

    train_rows = unique_rows[:train_end]
    val_rows = unique_rows[train_end:val_end]
    test_rows = unique_rows[val_end:]

    assert len(train_rows) > 0 and len(val_rows) > 0 and len(test_rows) > 0
    assert train_rows[-1]["eventTimestamp"] <= val_rows[0]["eventTimestamp"]
    assert val_rows[-1]["eventTimestamp"] <= test_rows[0]["eventTimestamp"]
    assert not ({r["rowId"] for r in train_rows} & {r["rowId"] for r in test_rows})

    return train_rows, val_rows, test_rows


def _rows_to_xy(rows: List[Dict[str, Any]]) -> Tuple[pd.DataFrame, np.ndarray]:
    x_data = [{k: float(r["features"][k]) for k in ML_FEATURE_KEYS} for r in rows]
    x_df = pd.DataFrame(x_data, columns=ML_FEATURE_KEYS)
    y = np.asarray([int(r["label"]) for r in rows], dtype=int)
    return x_df, y


def _score_validation(y_true: np.ndarray, y_prob: np.ndarray) -> Dict[str, float]:
    y_pred = (y_prob >= 0.5).astype(int)
    pos_present = len(np.unique(y_true)) == 2
    pr_auc = float(average_precision_score(y_true, y_prob)) if pos_present else 0.0
    roc_auc = float(roc_auc_score(y_true, y_prob)) if pos_present else 0.5
    recall = float(recall_score(y_true, y_pred, zero_division=0))
    brier = float(brier_score_loss(y_true, y_prob))
    return {
        "prAuc": round(pr_auc, 4),
        "rocAuc": round(roc_auc, 4),
        "recallAt05": round(recall, 4),
        "brierScore": round(brier, 4),
    }


def _train_and_select(
    rows: List[Dict[str, Any]],
    model_version: str,
    training_origin: str,
    is_synthetic: bool,
) -> Dict[str, Any]:
    train_rows, val_rows, test_rows = _chronological_split(rows)
    x_train, y_train = _rows_to_xy(train_rows)
    x_val, y_val = _rows_to_xy(val_rows)

    # 1. Baseline: Majority Class
    baseline = DummyClassifier(strategy="most_frequent")
    baseline.fit(x_train, y_train)
    base_probs = baseline.predict_proba(x_val)[:, 1] if baseline.classes_.shape[0] > 1 else np.zeros(len(y_val))
    base_metrics = _score_validation(y_val, base_probs)

    # 2. Balanced Calibrated Logistic Regression
    cv_folds = max(2, min(3, int(np.bincount(y_train).min())))
    lr_pipe = Pipeline(
        [
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(class_weight="balanced", C=0.5, max_iter=1000, random_state=42)),
        ]
    )
    cal_lr = CalibratedClassifierCV(estimator=lr_pipe, method="sigmoid", cv=cv_folds)
    cal_lr.fit(x_train, y_train)
    lr_probs = cal_lr.predict_proba(x_val)[:, 1]
    lr_metrics = _score_validation(y_val, lr_probs)

    # 3. Balanced Calibrated Random Forest
    rf_base = RandomForestClassifier(
        n_estimators=140,
        max_depth=6,
        min_samples_leaf=6,
        class_weight="balanced",
        random_state=42,
    )
    cal_rf = CalibratedClassifierCV(estimator=rf_base, method="sigmoid", cv=cv_folds)
    cal_rf.fit(x_train, y_train)
    rf_probs = cal_rf.predict_proba(x_val)[:, 1]
    rf_metrics = _score_validation(y_val, rf_probs)

    # Composite validation selection favoring PR-AUC + calibration (low Brier)
    lr_rank_score = lr_metrics["prAuc"] + 0.35 * lr_metrics["recallAt05"] - 0.5 * lr_metrics["brierScore"]
    rf_rank_score = rf_metrics["prAuc"] + 0.35 * rf_metrics["recallAt05"] - 0.5 * rf_metrics["brierScore"]

    selected_name = "random_forest" if rf_rank_score >= lr_rank_score else "logistic_regression"
    selected_model = cal_rf if selected_name == "random_forest" else cal_lr
    selected_val_metrics = rf_metrics if selected_name == "random_forest" else lr_metrics

    # Sanity SHAP vs LR global mean importance
    shap_val = compute_rf_shap_matrix(cal_rf, x_val[: min(50, len(x_val))])
    lr_val_contrib = compute_lr_contributions(cal_lr, x_val[: min(50, len(x_val))])
    mean_abs_shap = {
        k: round(float(np.mean(np.abs(shap_val[:, idx]))), 4)
        for idx, k in enumerate(ML_FEATURE_KEYS)
    }
    lr_coefs = get_standardized_lr_coefs(cal_lr)

    out_dir = MODELS_ROOT / model_version
    out_dir.mkdir(parents=True, exist_ok=True)
    bundle = {
        "modelVersion": model_version,
        "featureVersion": ML_FEATURE_VERSION,
        "featureKeys": ML_FEATURE_KEYS,
        "modelType": selected_name,
        "model": selected_model,
        "lrComparisonModel": cal_lr,
        "rfComparisonModel": cal_rf,
        "isSynthetic": is_synthetic,
        "trainingOrigin": training_origin,
        "moderateThreshold": 0.40,
        "highThreshold": 0.70,
    }
    joblib.dump(bundle, out_dir / "model_bundle.joblib")

    metadata = {
        "modelVersion": model_version,
        "featureVersion": ML_FEATURE_VERSION,
        "selectedModelType": selected_name,
        "trainingOrigin": training_origin,
        "isSynthetic": is_synthetic,
        "trainedAt": datetime.now(timezone.utc).isoformat(),
        "datasetSummary": {
            "totalRows": len(train_rows) + len(val_rows) + len(test_rows),
            "trainRows": len(train_rows),
            "valRows": len(val_rows),
            "testRows": len(test_rows),
            "positiveRateTrain": round(float(np.mean(y_train)), 4),
            "trainWindow": [train_rows[0]["eventTimestamp"], train_rows[-1]["eventTimestamp"]],
            "valWindow": [val_rows[0]["eventTimestamp"], val_rows[-1]["eventTimestamp"]],
            "testWindow": [test_rows[0]["eventTimestamp"], test_rows[-1]["eventTimestamp"]],
        },
        "validationComparison": {
            "majorityBaseline": base_metrics,
            "calibratedLogisticRegression": lr_metrics,
            "calibratedRandomForest": rf_metrics,
            "selected": selected_val_metrics,
        },
        "explainabilitySanity": {
            "topMeanAbsShapRf": dict(sorted(mean_abs_shap.items(), key=lambda kv: kv[1], reverse=True)[:8]),
            "lrStandardizedCoefs": lr_coefs,
        },
        "sampleAttributionPreview": round(float(np.mean(np.abs(lr_val_contrib))), 4),
    }
    _write_json(out_dir / "metadata.json", metadata)
    return metadata


def main() -> None:
    parser = argparse.ArgumentParser(description="Train Chess Hero Explainable Learning Risk model.")
    parser.add_argument(
        "--synthetic-pipeline-test",
        action="store_true",
        help="Train clearly tagged synthetic pipeline-test model when real data < 100 rows.",
    )
    args = parser.parse_args()

    real_rows: List[Dict[str, Any]] = []
    if REAL_DATASET_PATH.exists():
        raw_real = json.loads(REAL_DATASET_PATH.read_text(encoding="utf-8"))
        real_rows = raw_real.get("rows", [])

    if not args.synthetic_pipeline_test:
        labels = [int(r["label"]) for r in real_rows]
        unique_labels = set(labels)
        min_class_count = min(labels.count(0), labels.count(1)) if len(unique_labels) == 2 else 0

        if (
            len(real_rows) < ML_MIN_PRODUCTION_TRAINING_ROWS
            or len(unique_labels) < 2
            or min_class_count < 15
        ):
            status_payload = {
                "status": "NOT_READY",
                "reason": "INSUFFICIENT_DATA",
                "message": (
                    f"Real production dataset has {len(real_rows)} chronological labeled events "
                    f"(positive={labels.count(1)}, negative={labels.count(0)}); "
                    f"minimum {ML_MIN_PRODUCTION_TRAINING_ROWS} rows and >=15 per class required before fitting production ML."
                ),
                "realRowCount": len(real_rows),
                "minRequiredRows": ML_MIN_PRODUCTION_TRAINING_ROWS,
                "activeModelVersion": None,
                "featureVersion": ML_FEATURE_VERSION,
                "checkedAt": datetime.now(timezone.utc).isoformat(),
            }
            _write_json(PRODUCTION_STATUS_PATH, status_payload)
            print("[ml:train] PRODUCTION STATUS: NOT_READY (INSUFFICIENT_DATA)")
            print(f"[ml:train] Real labeled rows found: {len(real_rows)} / {ML_MIN_PRODUCTION_TRAINING_ROWS} minimum.")
            print("[ml:train] Honest deterministic Phase 10+11 fallback remains active in production.")
            return

        metadata = _train_and_select(
            rows=real_rows,
            model_version="production-v1",
            training_origin="REAL_PRODUCTION_DB",
            is_synthetic=False,
        )
        _write_json(
            PRODUCTION_STATUS_PATH,
            {
                "status": "READY",
                "reason": "TRAINED_FROM_REAL_DATA",
                "realRowCount": len(real_rows),
                "activeModelVersion": "production-v1",
                "featureVersion": ML_FEATURE_VERSION,
                "trainedAt": metadata["trainedAt"],
            },
        )
        print("[ml:train] Production model production-v1 trained and marked READY.")
        return

    # Synthetic pipeline-test mode: NEVER touches production_status.json
    syn_payload = generate_synthetic_pipeline_dataset()
    _write_json(SYNTHETIC_DATASET_PATH, syn_payload)
    metadata = _train_and_select(
        rows=syn_payload["rows"],
        model_version="synthetic-pipeline-test-v1",
        training_origin=SYNTHETIC_ORIGIN_TAG,
        is_synthetic=True,
    )
    print(f"[ml:train] Pipeline-test model trained ({SYNTHETIC_ORIGIN_TAG}).")
    print(
        f"[ml:train] Selected={metadata['selectedModelType']} "
        f"val_PR_AUC={metadata['validationComparison']['selected']['prAuc']} "
        f"val_Brier={metadata['validationComparison']['selected']['brierScore']}"
    )


if __name__ == "__main__":
    main()
