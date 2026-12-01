from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List
import numpy as np

from ml.features.schema import ML_FEATURE_VERSION

SYNTHETIC_ORIGIN_TAG = "SYNTHETIC — NOT FOR PRODUCTION MODEL EVALUATION"
SKILLS = [
    "OPENING_PRINCIPLES",
    "TACTICS",
    "ENDGAME_BASICS",
    "PIECE_SAFETY",
    "CHECKMATE_PATTERNS",
    "CALCULATION",
]


def _classify_subgroups(f: Dict[str, float]) -> Dict[str, str]:
    act = f["activityCount7d"]
    ev = f["evidenceCount"]
    rat = f["estimatedRating"]
    games = f["tournamentParticipationCount"] + (0 if abs(f["recentGameWinRate"] - 0.5) < 1e-6 else 1)

    return {
        "activityTier": "LOW" if act < 3 else ("MEDIUM" if act < 10 else "HIGH"),
        "evidenceTier": "SPARSE" if ev < 5 else ("MODERATE" if ev < 15 else "RICH"),
        "ratingTier": "STARTER" if rat < 850 else ("INTERMEDIATE" if rat < 1150 else "ADVANCED"),
        "gameExpTier": "NEW" if games < 1 else "EXPERIENCED",
    }


def generate_synthetic_pipeline_dataset(
    num_students: int = 36,
    events_per_student: int = 12,
    seed: int = 20261201,
) -> Dict[str, Any]:
    """
    Generate deterministic synthetic student trajectories strictly for testing
    the ML pipeline end-to-end when production real data is below threshold.
    NEVER used as production evidence or model evaluation claims.
    """
    rng = np.random.default_rng(seed)
    base_time = datetime(2026, 9, 1, 9, 0, tzinfo=timezone.utc)
    rows: List[Dict[str, Any]] = []

    for s_idx in range(num_students):
        student_hash = hashlib.sha256(f"synthetic-pipeline-student-{s_idx}".encode()).hexdigest()[:16]
        # Intrinsic student profile trajectory (progresses across time)
        latent_skill = float(rng.uniform(32.0, 82.0))
        base_rating = float(rng.uniform(620.0, 1280.0))
        frustration_propensity = float(rng.uniform(0.05, 0.55))

        for step in range(events_per_student):
            # Advance chronological clock across students with staggered timelines
            event_dt = base_time + timedelta(
                days=int(step * 4 + (s_idx % 5)),
                hours=int((s_idx * 3 + step * 5) % 18),
            )

            # Prior observable history strictly BEFORE this step
            prior_events = step + 2
            skill_mastery = float(np.clip(latent_skill + step * rng.uniform(-1.5, 2.8) + rng.normal(0, 4.0), 15.0, 96.0))
            overall_mastery = float(np.clip(skill_mastery + rng.normal(0, 6.0), 20.0, 95.0))
            target_difficulty = float(np.clip(base_rating + rng.uniform(-180.0, 320.0), 500.0, 1650.0))
            difficulty_gap = round(target_difficulty - base_rating, 1)

            recent_fail = float(np.clip(0.55 - (skill_mastery - 50.0) / 110.0 + rng.normal(0, 0.14), 0.0, 1.0))
            avg_mistakes = float(np.clip(recent_fail * 3.8 + max(0.0, difficulty_gap / 260.0) + rng.normal(0, 0.4), 0.0, 6.0))
            avg_hints = float(np.clip(recent_fail * 2.1 + rng.normal(0, 0.35), 0.0, 5.0))
            puzzle_success = float(np.clip(1.0 - recent_fail * 0.72 + rng.normal(0, 0.08), 0.1, 0.98))
            eng_risk = 1.0 if (recent_fail > 0.55 or rng.random() < frustration_propensity * 0.65) else (0.5 if rng.random() < 0.2 else 0.0)
            eng_conf = round(float(rng.uniform(0.35, 0.9)), 3) if eng_risk > 0 else round(float(rng.uniform(0.25, 0.85)), 3)

            act_7d = int(rng.integers(1, 16))
            hours_idle = round(float(rng.exponential(36.0)), 2)
            hours_idle = float(np.clip(hours_idle, 0.2, 420.0))

            features: Dict[str, float] = {
                "overallMastery": round(overall_mastery, 3),
                "targetSkillMastery": round(skill_mastery, 3),
                "targetSkillConfidence": round(prior_events / (prior_events + 4.0), 3),
                "evidenceCount": float(prior_events + int(rng.integers(1, 8))),
                "recentMasteryTrend": round(float(np.clip((0.5 - recent_fail) * 14.0 + rng.normal(0, 3.0), -25.0, 25.0)), 3),
                "weakSkillCount": float(int(np.clip(round((70.0 - overall_mastery) / 12.0), 0, 6))),
                "puzzleAttemptsTotal": float(prior_events + int(rng.integers(0, 12))),
                "puzzleSuccessRate": round(puzzle_success, 3),
                "recentPuzzleFailureRate": round(recent_fail, 3),
                "avgRecentMistakes": round(avg_mistakes, 3),
                "avgRecentHints": round(avg_hints, 3),
                "puzzleRetryCount": float(1 if recent_fail > 0.6 and rng.random() < 0.4 else 0),
                "targetDifficulty": round(target_difficulty, 1),
                "difficultyGap": float(difficulty_gap),
                "lessonCompletionCount": float(step // 2 + int(rng.integers(0, 3))),
                "incompleteLessonCount": float(1 if recent_fail > 0.5 and rng.random() < 0.45 else 0),
                "hoursSinceLastLesson": round(float(np.clip(hours_idle * 1.4, 0.5, 650.0)), 2),
                "estimatedRating": round(base_rating, 1),
                "recentGameWinRate": round(float(np.clip(0.35 + (skill_mastery / 140.0) + rng.normal(0, 0.12), 0.0, 1.0)), 3),
                "recentResignationRate": round(float(np.clip(eng_risk * 0.25 + rng.uniform(0, 0.1), 0.0, 1.0)), 3),
                "tournamentParticipationCount": float(int(rng.integers(0, 4)) if step > 4 else 0),
                "engagementRiskSignal": float(eng_risk),
                "engagementConfidence": float(eng_conf),
                "activityCount7d": float(act_7d),
                "hoursSinceLastActivity": float(hours_idle),
            }

            # Ground-truth stochastic struggle risk log-odds driven by plausible educational relationships
            logit = (
                -0.35
                + 1.65 * recent_fail
                + 0.45 * avg_mistakes
                + 0.90 * eng_risk
                + 0.0042 * difficulty_gap
                - 0.038 * (skill_mastery - 55.0)
                - 0.035 * features["recentMasteryTrend"]
                + 0.0025 * min(hours_idle, 240.0)
                + 0.18 * features["weakSkillCount"]
                - 0.65 * features["puzzleSuccessRate"]
            )
            true_prob = 1.0 / (1.0 + np.exp(-logit))
            label = 1 if rng.random() < true_prob else 0

            rows.append(
                {
                    "rowId": f"syn_{student_hash}_{step}",
                    "studentHash": student_hash,
                    "eventTimestamp": event_dt.isoformat(),
                    "targetType": "PUZZLE" if step % 3 != 0 else "LESSON",
                    "targetSkill": SKILLS[(s_idx + step) % len(SKILLS)],
                    "label": int(label),
                    "featureVersion": ML_FEATURE_VERSION,
                    "features": features,
                    "subgroups": _classify_subgroups(features),
                    "syntheticOrigin": SYNTHETIC_ORIGIN_TAG,
                }
            )
            # Slow skill progression & rating nudge over time
            latent_skill = float(np.clip(latent_skill + (1.2 if label == 0 else -0.3), 18.0, 95.0))
            base_rating = float(np.clip(base_rating + (14.0 if label == 0 else -6.0), 500.0, 1650.0))

    pos_count = sum(1 for r in rows if r["label"] == 1)
    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "featureVersion": ML_FEATURE_VERSION,
        "origin": SYNTHETIC_ORIGIN_TAG,
        "stats": {
            "totalRows": len(rows),
            "positiveLabels": pos_count,
            "negativeLabels": len(rows) - pos_count,
        },
        "rows": rows,
    }
