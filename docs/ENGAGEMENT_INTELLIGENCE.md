# Emotion & Engagement Intelligence (Phase 11)

> **Important Non-Clinical Notice:** The Chess Hero engagement layer estimates **temporary learning and engagement signals** (such as `FOCUSED`, `STRUGGLING`, `CONFIDENT`, or `DISENGAGED`) strictly to personalize learning pace and content variety. It does **not** make psychological, psychiatric, or medical diagnoses, nor does it infer definitive emotional truth about a child.

---

## 1. Architecture & Adaptive Context Flow

```mermaid
flowchart TD
    A["Chess Activity + Learning Performance\n(PuzzleAttempt, StudentLessonProgress, Game)"] --> C["RuleBasedEngagementProvider\n(EngagementProvider Interface)"]
    B["Optional Self-Reflection\n(EmotionReflection Check-In)"] --> C
    C --> D["StudentEngagementState\n(Derived Signal + Confidence + ExpiresAt)"]
    D --> E["Phase 10 Mastery & Prerequisite Engine\n(Primary Authority)"]
    E --> F["RecommendationService Contextual Modifier\n(Engagement Never Overrides Mastery)"]
    F --> G["Personalized Student Next Step,\nTeacher Diagnostics & Parent High-Level Summary"]
```

---

## 2. Normalized Engagement States & Sources

Defined in [`StudentEngagementState`](../backend/src/models/StudentEngagementState.ts):
- **States (`EngagementState`):** `ENGAGED`, `FOCUSED`, `STRUGGLING`, `FRUSTRATED`, `DISENGAGED`, `CONFIDENT`, `NEUTRAL`, `UNKNOWN`.
- **Sources (`EngagementSource`):** `SELF_REFLECTION`, `PUZZLE_BEHAVIOR`, `GAME_BEHAVIOR`, `LESSON_BEHAVIOR`, `MODEL_PREDICTION`, `TEACHER_OBSERVATION`.

---

## 3. Behavioral Signals & Voluntary Reflections

### Behavioral Signals (`RuleBasedEngagementProvider`)
Evaluated across non-biometric educational interactions without storing raw media:
- **Puzzle Behavior:** repeated unsolved attempts/failures, mistake counts, hint frequency, abandoned `IN_PROGRESS` sessions (`> 20 min` stale), and clean higher-difficulty solves (`mistakes = 0, hints = 0, difficulty >= 850`).
- **Lesson Behavior:** lesson completions, stalled `IN_PROGRESS` sessions (`>= 45 min`), and multi-day inactivity (`>= 5 days`).
- **Chess Behavior:** completed wins/draws, early quick resignations (`moveCount < 14`), and abandoned games.

### Voluntary Self-Reflection (`EmotionReflection`)
Students may optionally answer *"How are you feeling about practice?"* via `POST /api/students/engagement/reflection`:
- `CONFIDENT` → `CONFIDENT`
- `GOOD` / `HAPPY` → `ENGAGED`
- `OKAY` → `FOCUSED`
- `DIFFICULT` / `NERVOUS` / `DISAPPOINTED` → `STRUGGLING`
- `FRUSTRATED` → `FRUSTRATED`

Students are never penalized for negative reflections (`XP` and mastery remain untouched), and repeated identical submissions within a 2-minute window are deduplicated safely.

---

## 4. Confidence Calculation (`0.0 – 1.0`)

Implemented in [`engagement.provider.ts`](../backend/src/services/engagement.provider.ts):
$$\text{effectiveSupport} = \text{topVote} + 0.35 \cdot \text{sameValenceWeight}$$
$$\text{baseStrength} = \frac{\text{effectiveSupport}}{\text{effectiveSupport} + 1.8}, \qquad \text{agreementRatio} = \frac{\text{effectiveSupport}}{\text{effectiveSupport} + \text{oppositeValenceWeight} + \epsilon}$$
$$\text{confidence} = \text{clamp}\big(0.05,\ 0.95,\ \text{baseStrength} \times (0.5 + 0.5 \cdot \text{agreementRatio}) \times \text{avgFreshness} \times \text{singleSignalCap}\big)$$
- When evidence comes from only one source and one event (`supportingSignalsCount <= 1`), `singleSignalCap = 0.45` prevents false high certainty from a single click.
- Conflicting positive/negative signals lower `agreementRatio`; aged signals lower `avgFreshness`.

---

## 5. Temporal Decay & Retention

Engagement is explicitly modeled as temporary:
$$w(\Delta h) = \begin{cases} 0 & \text{if } t > \text{expiresAt} \text{ or } \Delta h > H_{\max} \\ 0.5^{\Delta h / H} & \text{otherwise} \end{cases}$$
- **Self-Reflection Window:** half-life $H = 4\text{h}$, hard expiry $H_{\max} = 12\text{h}$.
- **Behavioral Window:** half-life $H = 6\text{h}$, acute expiry $H_{\max} = 24\text{h}$ (`48h` lookback for stalled inactivity).
- **Retention Cap:** Derived snapshots in `StudentEngagementState` are capped to at most 60 recent entries per student and auto-pruned after 30 days (`retainUntil` TTL index).

---

## 6. Adaptive Learning Integration (`RecommendationService`)

**Strict Priority Hierarchy:**
$$\text{Skill Mastery} \rightarrow \text{Weakness} \rightarrow \text{Prerequisites} \rightarrow \text{Difficulty} \rightarrow \text{Engagement Context}$$
Engagement acts solely as a contextual modifier (`[-15, +15]` points after prerequisite filtering) when confidence `>= 0.30`:
- **`FRUSTRATED`:** Boosts guided lessons (`+12`) and achievable puzzles `<= 650` (`+11`), penalizes high cognitive load `>= 900` (`-15`), and triggers `EASE_DOWN` adaptation.
- **`STRUGGLING`:** Boosts lessons (`+10`), lower-difficulty practice `<= 750` (`+8`), and spaced review (`+5`).
- **`DISENGAGED`:** Rotates toward unexplored skills (`+10`) or different activity types (`+6`) without dropping mastery goals.
- **`CONFIDENT`:** Only enables difficulty `STEP_UP` / harder puzzle boost (`+8`) when target skill `masteryScore >= 65`.
- **Fallback Resilience:** If engagement estimation fails or returns `UNKNOWN` / expired (`confidence = 0`), Phase 10 recommendations operate unchanged.

---

## 7. Privacy, Child Safety & Repository Dataset Audit

- **Zero Raw Biometrics:** No webcam frames, audio recordings, voice embeddings, or facial landmarks are collected or stored.
- **Role Scoping & Security:** Students access only their own reflection/history endpoints and cannot submit arbitrary `confidence` or internal weights (`strict` Zod validation). Teachers access engagement diagnostics only for students enrolled in their classes; Parents receive only a high-level `learningSignalLabel` and supportive suggestion without detailed mood transcripts or biometric logs.
- **Future ML Extension (`EngagementProvider`):** `EngagementService.setProvider(...)` accepts any implementation of `EngagementProvider` (defaulting to `RuleBasedEngagementProvider`). A repository scan confirmed no pre-existing facial, speech, or student-emotion datasets exist in this repo at Phase 11; future dataset adoption must verify pediatric suitability, consent, and demographic bias controls before training.
