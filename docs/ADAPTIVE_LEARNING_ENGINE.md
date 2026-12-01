# Adaptive Learning & Personalization Engine (Phase 10)

The Kids Chess & Strategic Thinking Academy adaptive engine uses an **explainable, deterministic pipeline** built on existing student activity records (`StudentLessonProgress`, `PuzzleAttempt`, `Game`, `TournamentParticipant`, and `TeacherAssignment`). No external LLM APIs or opaque black-box ML models are used in Phase 10; all mastery updates and recommendation decisions can be traced step by step.

---

## 1. Adaptive Learning Architecture & Pipeline

```mermaid
flowchart TD
    A["Student Activity\n(Puzzles, Lessons, Games, Tournaments)"] --> B["MasteryService\n(Deterministic + Idempotent Evidence Ledger)"]
    B --> C["StudentSkillMastery & MasteryEvidence\n(MongoDB)"]
    C --> D["Weakness Detection\n(Score, Failure Streak, Hints, Confidence, Bottleneck)"]
    C --> E["Difficulty Adaptation\n(EASE_DOWN / STEADY / STEP_UP)"]
    D --> F["Content Eligibility Filter\n(Published, Unlocked Order, Prerequisites, Freshness)"]
    E --> F
    F --> G["Explainable Content Scorer\n(0-100 Deterministic Formula)"]
    G --> H["Next Best Content, Learning Path,\nTeacher Diagnostics & Parent Summary"]
```

---

## 2. Centralized Skill Taxonomy

Defined in [`backend/src/config/skills.ts`](../backend/src/config/skills.ts) (`SKILL_TAXONOMY`), mapping existing lesson categories (`Lesson.category`) and puzzle themes (`Puzzle.theme`) cleanly without duplicating domain concepts:

- **Foundation (Tier 1):** `OPENING`, `CENTER_CONTROL`, `DEVELOPMENT`, `KING_SAFETY`, `MATERIAL`
- **Tactical (Tiers 1–3):** `CHECK`, `CHECKMATE`, `TACTICS`, `FORK`, `ADVANCED_FORK`, `PIN`, `SKEWER`, `DISCOVERY`, `DEFENSE`
- **Endgame (Tiers 2–3):** `ENDGAME`, `PAWN_ENDGAME`, `BASIC_MATE`
- **Strategic (Tier 3):** `CALCULATION`, `STRATEGY`

Each `Lesson` and `Puzzle` optionally accepts explicit `skills?: SkillId[]` and `prerequisites?: SkillId[]` while falling back deterministically via `getLessonSkills()` and `getPuzzleSkills()`.

---

## 3. Mastery Calculation Formula (`v1.0-deterministic`)

Implemented in [`backend/src/services/mastery.service.ts`](../backend/src/services/mastery.service.ts).

- **Prior State:** `masteryScore = 50` (neutral baseline), `confidence = 0`, `evidenceCount = 0`.
- **Confidence Saturation:**
  $$\text{confidence} = \frac{\text{evidenceCount}}{\text{evidenceCount} + 4} \in [0, 1)$$
- **Confidence-Damped Update:**
  $$\text{volatilityFactor} = 1 - 0.35 \times \text{confidence}$$
  $$\text{newMastery} = \text{clamp}\big(0, 100,\ \text{oldMastery} + \text{round}(\text{rawDelta} \times \text{volatilityFactor})\big)$$
- **Evidence Sources (`rawDelta`):**
  - **Solved Puzzle:** `difficultyFactor` scales `0.8x` (400 Elo) to `1.5x` (2000 Elo). `rawDelta = 12 * difficultyFactor - (3.5 * mistakes + 3.0 * hintsUsed + 2.0 * retries)`. Clean difficult solves earn much higher positive evidence (`+14..+18`) than easy solves with hints (`+1..+2`).
  - **Failed / Struggled Puzzle (`mistakes >= 2` or `FAILED`):** Negative evidence scaled higher on easier puzzles (`easinessFactor` `1.3 -> 0.8`), bounded `[-18, -5]`.
  - **Lesson Completion:** First completion awards `+8` to `+16` scaled by difficulty & quiz score; repeats give light reinforcement (`+3`).
  - **Chess Games & Tournaments:** AI, Multiplayer, and Tournament outcomes apply moderated `70%` deltas across `OPENING`, `TACTICS`, `KING_SAFETY`, `ENDGAME`, `CHECKMATE`, and `DEFENSE`. Tournament champions earn an idempotent bonus (`+6`) across `TACTICS`, `CALCULATION`, `ENDGAME`.

---

## 4. Evidence Ledger & Idempotency

Persisted via [`MasteryEvidence`](../backend/src/models/MasteryEvidence.ts) with a unique compound database index on:
```text
{ studentId: 1, skillId: 1, evidenceKey: 1 }
```
Each learning event uses a deterministic `evidenceKey` (e.g., `PUZZLE_SOLVED:<attemptId>`, `PUZZLE_STRUGGLE:<attemptId>`, `LESSON_COMPLETED:<lessonId>`, `GAME:<gameId>`, `TOURNAMENT_CHAMPION:<tournamentId>`). Re-processing or concurrent retries hit the unique index and return `duplicatePrevented: true` without mutating mastery scores twice.

---

## 5. Multi-Factor Weakness Detection

Implemented in `MasteryService.detectWeaknesses()`:
Combines five deterministic signals rather than a single cutoff:
1. **Score Deficit:** `max(0, 75 - masteryScore) * 0.85`
2. **Recent Failure Streak:** `recentFailures * 12` (over last 5 events)
3. **Mistake & Hint Reliance:** `min(18, avgMistakes * 5 + avgHints * 4)`
4. **Low Confidence / Unassessed Foundation:** `+8` when `confidence < 0.45`, `+12` for unassessed tier-1 foundations
5. **Prerequisite Bottleneck Weight:** `+3` per downstream skill blocked by this skill

---

## 6. Content Eligibility & Prerequisite Logic

Implemented in [`backend/src/services/recommendation.service.ts`](../backend/src/services/recommendation.service.ts):
- Excludes unpublished content (`isPublished !== true`).
- Respects sequential lesson locks (`Lesson.order` via `StudentLessonProgress`).
- Enforces skill prerequisites (`PREREQUISITE_MASTERY_THRESHOLD = 55`):
  - Tier-3 skills (e.g. `ADVANCED_FORK` requires `FORK >= 55`, `DISCOVERY` requires `PIN >= 55`, `CALCULATION` requires `FORK` & `CHECKMATE >= 55`) and explicit `content.prerequisites` remain locked until prerequisites are mastered with evidence.
- Filters out already completed items unless spaced review applies (`masteryScore < 60`, negative trend, or `>= 14` days since last practice).
- Filters out puzzles failed `>= 3` times in the last `2` hours to prevent frustration loops.

---

## 7. Difficulty Adaptation & Personalized Scoring Formula

### Difficulty Adaptation
- **`EASE_DOWN`:** Triggered by `>= 2` negative recent outcomes or severe weakness (`< 45`). Lowers puzzle target (`rating - 180`, `450..850`) and prefers `BEGINNER` lessons.
- **`STEADY`:** Default balanced matching near current chess rating (`550..1100`).
- **`STEP_UP`:** Triggered by `>= 3` consecutive positive solves without severe weakness. Nudges target upward (`rating + 150`, `750..1550`).

### Scoring Equation (`0–100`)
$$\text{Score} = \text{WeaknessRelevance}_{(0..35)} + \text{SkillRelevance}_{(0..15)} + \text{DifficultyFit}_{(0..20)} + \text{PrerequisiteReadiness}_{(0..10)} + \text{RecentPerformanceAlign}_{(0..10)} + \text{FreshnessAndReview}_{(0..10)}$$

Deterministic tie-breaking uses uncompleted before review, smaller distance from `targetDifficulty`, and lexical `contentId`.

---

## 8. Explainability & Role-Specific Views

- **Student Portal (`GET /api/students/adaptive/*`):** Returns `"Your Next Step"` with encouraging `childFriendlyReason`, skill badge, adapted difficulty, and dynamic 4–5 step `Personalized Learning Path`, omitting internal formula weights.
- **Teacher Portal:** Extends `GET /api/teacher/students/:studentId` with strongest skills, weaknesses (e.g., failure rates/hint usage reasons), recent improvements, and recommended next area.
- **Parent Portal:** Extends `GET /api/parent/children/:studentId` and `/api/parent/dashboard` with high-level `parentSummary` (`currentLearningFocus`, `strengthLabel`, `needsPracticeLabel`, `nextGoal`).

---

## 9. Future ML Extension Point

`MasteryService` and `RecommendationService` expose pure TypeScript DTO boundaries (`StudentSkillMasteryDTO`, `WeaknessDTO`, `RecommendationItemDTO`, and `MasteryEvidence` time-series). A future learned model (e.g., BKT, IRT, or collaborative ranker) can be introduced cleanly by implementing an alternate scorer behind `RecommendationService.getRecommendations()` and logging offline training labels from `MasteryEvidence` without altering database schemas or REST API contracts.
