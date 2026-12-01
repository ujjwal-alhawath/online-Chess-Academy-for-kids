from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
import joblib
import numpy as np
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    log_loss,
    precision_score,
    recall_score,
    roc_auc_score,
)

from ml.features.explain import (
    compute_rf_shap_matrix,
    get_standardized_lr_coefs,
)
from ml.features.schema import ML_FEATURE_KEYS
from ml.training.synthetic import SYNTHETIC_ORIGIN_TAG
from ml.training.train import (
    MODELS_ROOT,
    PRODUCTION_STATUS_PATH,
    REAL_DATASET_PATH,
    SYNTHETIC_DATASET_PATH,
    _chronological_split,
    _rows_to_xy,
    _write_json,
)

EVAL_DIR = REPO_ROOT / "ml" / "evaluation"
REAL_EVAL_REPORT_PATH = EVAL_DIR / "evaluation_report.json"
SYN_EVAL_REPORT_PATH = EVAL_DIR / "synthetic_pipeline_test_report.json"


def _compute_ten_metrics(y_true: np.ndarray, y_prob: np.ndarray, threshold: float = 0.5) -> Dict[str, Any]:
    y_pred = (y_prob >= threshold).astype(int)
    cm = confusion_matrix(y_true, y_pred, labels=[0, 1])
    tn, fp, fn, tp = (int(cm[0, 0]), int(cm[0, 1]), int(cm[1, 0]), int(cm[1, 1]))
    specificity = float(tn / (tn + fp)) if (tn + fp) > 0 else 0.0
    both_classes = len(np.unique(y_true)) == 2
    clipped_prob = np.clip(y_prob, 1e-6, 1 - 1e-6)

    return {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, y_pred, zero_division=0)), 4),
        "rocAuc": round(float(roc_auc_score(y_true, y_prob)) if both_classes else 0.5, 4),
        "prAuc": round(float(average_precision_score(y_true, y_prob)) if both_classes else float(np.mean(y_true)), 4),
        "specificity": round(specificity, 4),
        "logLoss": round(float(log_loss(y_true, clipped_prob, labels=[0, 1])), 4),
        "brierScore": round(float(brier_score_loss(y_true, y_prob)), 4),
        "confusionMatrix": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
    }


def _compute_calibration_bins(y_true: np.ndarray, y_prob: np.ndarray, n_bins: int = 5) -> Dict[str, Any]:
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    bins = []
    ece = 0.0
    n = len(y_true)

    for i in range(n_bins):
        lo, hi = float(edges[i]), float(edges[i + 1])
        mask = (y_prob >= lo) & (y_prob <= hi if i == n_bins - 1 else y_prob < hi)
        cnt = int(np.sum(mask))
        if cnt == 0:
            continue
        pred_mean = float(np.mean(y_prob[mask]))
        emp_rate = float(np.mean(y_true[mask]))
        ece += (cnt / max(1, n)) * abs(pred_mean - emp_rate)
        bins.append(
            {
                "binRange": [round(lo, 2), round(hi, 2)],
                "count": cnt,
                "predictedMean": round(pred_mean, 4),
                "empiricalRate": round(emp_rate, 4),
            }
        )

    return {
        "expectedCalibrationError": round(ece, 4),
        "bins": bins,
    }


def _compute_subgroup_audit(
    test_rows: List[Dict[str, Any]],
    y_true: np.ndarray,
    y_prob: np.ndarray,
) -> Dict[str, List[Dict[str, Any]]]:
    dimensions = ["activityTier", "evidenceTier", "ratingTier", "gameExpTier"]
    audit: Dict[str, List[Dict[str, Any]]] = {}

    for dim in dimensions:
        tiers: Dict[str, List[int]] = {}
        for idx, row in enumerate(test_rows):
            tier_val = str(row.get("subgroups", {}).get(dim, "UNKNOWN"))
            tiers.setdefault(tier_val, []).append(idx)

        dim_results = []
        for tier_val, idxs in sorted(tiers.items()):
            yt = y_true[idxs]
            yp = y_prob[idxs]
            y_pred = (yp >= 0.5).astype(int)
            cm = confusion_matrix(yt, y_pred, labels=[0, 1])
            tn, fp, _, _ = (int(cm[0, 0]), int(cm[0, 1]), int(cm[1, 0]), int(cm[1, 1]))
            fpr = float(fp / (fp + tn)) if (fp + tn) > 0 else 0.0
            dim_results.append(
                {
                    "tier": tier_val,
                    "count": len(idxs),
                    "positiveRate": round(float(np.mean(yt)), 4),
                    "recall": round(float(recall_score(yt, y_pred, zero_division=0)), 4),
                    "precision": round(float(precision_score(yt, y_pred, zero_division=0)), 4),
                    "fpr": round(fpr, 4),
                    "brierScore": round(float(brier_score_loss(yt, yp)), 4),
                }
            )
        audit[dim] = dim_results

    return audit


def evaluate_bundle(model_dir: Path, dataset_path: Path, output_path: Path) -> Dict[str, Any]:
    bundle = joblib.load(model_dir / "model_bundle.joblib")
    metadata = json.loads((model_dir / "metadata.json").read_text(encoding="utf-8"))
    dataset = json.loads(dataset_path.read_text(encoding="utf-8"))

    _, _, test_rows = _chronological_split(dataset["rows"])
    x_test, y_test = _rows_to_xy(test_rows)

    selected_model = bundle["model"]
    y_prob = selected_model.predict_proba(x_test)[:, 1]
    y_prob_lr = bundle["lrComparisonModel"].predict_proba(x_test)[:, 1]
    y_prob_rf = bundle["rfComparisonModel"].predict_proba(x_test)[:, 1]

    metrics = _compute_ten_metrics(y_test, y_prob, threshold=0.5)
    calibration = _compute_calibration_bins(y_test, y_prob)
    subgroups = _compute_subgroup_audit(test_rows, y_test, y_prob)

    # Global explainability (SHAP RF vs LR standardized coefficients)
    shap_matrix = compute_rf_shap_matrix(bundle["rfComparisonModel"], x_test)
    rf_global = [
        {
            "feature": key,
            "meanAbsShap": round(float(np.mean(np.abs(shap_matrix[:, idx]))), 4),
            "meanSignedShap": round(float(np.mean(shap_matrix[:, idx])), 4),
        }
        for idx, key in enumerate(ML_FEATURE_KEYS)
    ]
    rf_global.sort(key=lambda item: item["meanAbsShap"], reverse=True)
    lr_coefs = get_standardized_lr_coefs(bundle["lrComparisonModel"])

    report = {
        "status": "EVALUATED",
        "evaluatedAt": datetime.now(timezone.utc).isoformat(),
        "modelVersion": bundle["modelVersion"],
        "selectedModelType": bundle["modelType"],
        "featureVersion": bundle["featureVersion"],
        "isSynthetic": bool(bundle.get("isSynthetic", False)),
        "trainingOrigin": bundle.get("trainingOrigin", "UNKNOWN"),
        "testRowsCount": len(test_rows),
        "testWindow": metadata["datasetSummary"]["testWindow"],
        "metrics": metrics,
        "modelComparisonOnTest": {
            "calibratedLogisticRegression": _compute_ten_metrics(y_test, y_prob_lr),
            "calibratedRandomForest": _compute_ten_metrics(y_test, y_prob_rf),
        },
        "calibration": calibration,
        "subgroupAudit": subgroups,
        "globalExplainability": {
            "topShapFeaturesRf": rf_global[:10],
            "lrStandardizedCoefficients": lr_coefs,
        },
    }
    _write_json(output_path, report)
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate Chess Hero ML model on held-out chronological test split.")
    parser.add_argument(
        "--synthetic-pipeline-test",
        action="store_true",
        help="Evaluate synthetic pipeline-test-v1 bundle clearly stamped non-production.",
    )
    args = parser.parse_args()

    if not args.synthetic_pipeline_test:
        prod_status = (
            json.loads(PRODUCTION_STATUS_PATH.read_text(encoding="utf-8"))
            if PRODUCTION_STATUS_PATH.exists()
            else {"status": "NOT_READY", "reason": "MISSING_MODEL"}
        )
        if prod_status.get("status") != "READY":
            report = {
                "status": "NOT_READY",
                "reason": prod_status.get("reason", "INSUFFICIENT_DATA"),
                "message": prod_status.get(
                    "message",
                    "Production model not trained because insufficient real historical data exists.",
                ),
                "realRowCount": prod_status.get("realRowCount", 0),
                "evaluatedAt": datetime.now(timezone.utc).isoformat(),
            }
            _write_json(REAL_EVAL_REPORT_PATH, report)
            print("[ml:evaluate] PRODUCTION EVALUATION: NOT_READY (INSUFFICIENT_DATA)")
            print(f"[ml:evaluate] Report written to {REAL_EVAL_REPORT_PATH}")
            return

        prod_dir = MODELS_ROOT / str(prod_status["activeModelVersion"])
        report = evaluate_bundle(prod_dir, REAL_DATASET_PATH, REAL_EVAL_REPORT_PATH)
        print(
            f"[ml:evaluate] Production {report['modelVersion']} PR-AUC={report['metrics']['prAuc']} "
            f"ROC-AUC={report['metrics']['rocAuc']} Brier={report['metrics']['brierScore']}"
        )
        return

    syn_dir = MODELS_ROOT / "synthetic-pipeline-test-v1"
    report = evaluate_bundle(syn_dir, SYNTHETIC_DATASET_PATH, SYN_EVAL_REPORT_PATH)
    print(f"[ml:evaluate] Evaluated {SYNTHETIC_ORIGIN_TAG}")
    print(
        f"[ml:evaluate] Test metrics -> Acc={report['metrics']['accuracy']} Prec={report['metrics']['precision']} "
        f"Rec={report['metrics']['recall']} F1={report['metrics']['f1']} ROC-AUC={report['metrics']['rocAuc']} "
        f"PR-AUC={report['metrics']['prAuc']} Spec={report['metrics']['specificity']} "
        f"LogLoss={report['metrics']['logLoss']} Brier={report['metrics']['brierScore']}"
    )


if __name__ == "__main__":
    main()
