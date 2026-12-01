# Chess Hero — Explainable AI / ML Intelligence Layer (Phase 12)

Isolated Python ML workspace for training, evaluating, and serving explainable upcoming learning-risk predictions.

## Layout
- `features/schema.py` — Versioned `v1` feature vector schema (25 non-PII numeric features + strict Pydantic validation bounds).
- `training/train.py` — Reproducible chronological training script (`Baseline`, `LogisticRegression`, `RandomForest`). Enforces minimum real sample guard (`>= 100` rows); supports `--synthetic-pipeline-test` strictly tagged for offline pipeline verification.
- `training/synthetic.py` — Deterministic longitudinal synthetic sequence generator (`SYNTHETIC — NOT FOR PRODUCTION MODEL EVALUATION`).
- `evaluation/evaluate.py` — Held-out test evaluation (10 metrics, calibration bins, non-sensitive educational subgroup audit, global SHAP vs coefficient explainability).
- `service/app.py` — FastAPI prediction service authenticated via `x-internal-ml-secret`. Never exposes training routes.

## Commands (run from repository root)
```bash
npm run ml:dataset
npm run ml:train
npm run ml:evaluate
npm run ml:serve
```
