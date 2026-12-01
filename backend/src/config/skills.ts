import { PuzzleTheme } from '../models/Puzzle';
import { LessonCategory, LessonDifficulty } from '../models/Lesson';

export type SkillCategory = 'FOUNDATION' | 'TACTICAL' | 'ENDGAME' | 'STRATEGIC';

export const SKILL_IDS = [
  'OPENING',
  'CENTER_CONTROL',
  'DEVELOPMENT',
  'KING_SAFETY',
  'MATERIAL',
  'CHECK',
  'CHECKMATE',
  'TACTICS',
  'FORK',
  'ADVANCED_FORK',
  'PIN',
  'SKEWER',
  'DISCOVERY',
  'DEFENSE',
  'CALCULATION',
  'ENDGAME',
  'PAWN_ENDGAME',
  'BASIC_MATE',
  'STRATEGY',
] as const;

export type SkillId = (typeof SKILL_IDS)[number];

export interface SkillDefinition {
  id: SkillId;
  name: string;
  category: SkillCategory;
  description: string;
  childFriendlyGoal: string;
  difficultyTier: 1 | 2 | 3;
  prerequisites: SkillId[];
  puzzleThemes: PuzzleTheme[];
  lessonCategories: LessonCategory[];
}

export const PREREQUISITE_MASTERY_THRESHOLD = 55;
export const WEAKNESS_MASTERY_THRESHOLD = 65;

/**
 * Centralized, extensible single source of truth for chess learning skills.
 * Connects existing Puzzle themes and Lesson categories without duplicating
 * domain concepts.
 */
export const SKILL_TAXONOMY: Record<SkillId, SkillDefinition> = {
  OPENING: {
    id: 'OPENING',
    name: 'Opening Principles',
    category: 'FOUNDATION',
    description: 'Start the game with strong pawn moves, piece activity, and safety.',
    childFriendlyGoal: 'Build a strong army from move one!',
    difficultyTier: 1,
    prerequisites: [],
    puzzleThemes: [],
    lessonCategories: ['OPENINGS'],
  },
  CENTER_CONTROL: {
    id: 'CENTER_CONTROL',
    name: 'Center Control',
    category: 'FOUNDATION',
    description: 'Fight for e4, d4, e5, and d5 so pieces command maximum squares.',
    childFriendlyGoal: 'Claim the center of the board early!',
    difficultyTier: 1,
    prerequisites: [],
    puzzleThemes: [],
    lessonCategories: ['CHESS_BASICS', 'OPENINGS'],
  },
  DEVELOPMENT: {
    id: 'DEVELOPMENT',
    name: 'Piece Development',
    category: 'FOUNDATION',
    description: 'Understand how pieces move cleanly into active squares.',
    childFriendlyGoal: 'Wake up your Knights and Bishops fast!',
    difficultyTier: 1,
    prerequisites: [],
    puzzleThemes: [],
    lessonCategories: ['PIECE_MOVEMENT', 'OPENINGS'],
  },
  KING_SAFETY: {
    id: 'KING_SAFETY',
    name: 'King Safety',
    category: 'FOUNDATION',
    description: 'Protect the King by castling early and keeping pawn shields intact.',
    childFriendlyGoal: 'Keep your King safe in a sturdy castle!',
    difficultyTier: 1,
    prerequisites: ['OPENING'],
    puzzleThemes: [],
    lessonCategories: ['OPENINGS'],
  },
  MATERIAL: {
    id: 'MATERIAL',
    name: 'Material Awareness',
    category: 'FOUNDATION',
    description: 'Spot hanging pieces and compare trades accurately.',
    childFriendlyGoal: 'Win extra pieces and guard your own!',
    difficultyTier: 1,
    prerequisites: ['DEVELOPMENT'],
    puzzleThemes: [],
    lessonCategories: ['PIECE_MOVEMENT', 'CHESS_BASICS'],
  },
  CHECK: {
    id: 'CHECK',
    name: 'Checking Attacks',
    category: 'TACTICAL',
    description: 'Find forcing checks that gain time or win targets.',
    childFriendlyGoal: 'Challenge the enemy King safely!',
    difficultyTier: 1,
    prerequisites: ['DEVELOPMENT'],
    puzzleThemes: [],
    lessonCategories: ['PIECE_MOVEMENT'],
  },
  CHECKMATE: {
    id: 'CHECKMATE',
    name: 'Checkmate Patterns',
    category: 'TACTICAL',
    description: 'Recognize clean finishing patterns including back-rank mates.',
    childFriendlyGoal: 'Spot the winning checkmate move!',
    difficultyTier: 1,
    prerequisites: ['CHECK'],
    puzzleThemes: ['CHECKMATE', 'MATE_IN_ONE'],
    lessonCategories: ['PATTERN_RECOGNITION', 'TACTICS'],
  },
  TACTICS: {
    id: 'TACTICS',
    name: 'Tactical Vision',
    category: 'TACTICAL',
    description: 'Combine captures, threats, and targets into concrete plans.',
    childFriendlyGoal: 'Spot clever tactical tricks on the board!',
    difficultyTier: 1,
    prerequisites: ['DEVELOPMENT', 'MATERIAL'],
    puzzleThemes: ['TACTICAL', 'PATTERN_RECOGNITION'],
    lessonCategories: ['TACTICS'],
  },
  FORK: {
    id: 'FORK',
    name: 'Fork Tactics',
    category: 'TACTICAL',
    description: 'Use one piece to attack two valuable enemy targets at once.',
    childFriendlyGoal: 'Attack two enemy pieces with one smart move!',
    difficultyTier: 2,
    prerequisites: ['TACTICS'],
    puzzleThemes: ['FORK'],
    lessonCategories: ['TACTICS'],
  },
  ADVANCED_FORK: {
    id: 'ADVANCED_FORK',
    name: 'Double Attacks & Deep Forks',
    category: 'TACTICAL',
    description: 'Set up multi-move forks and complex double attacks.',
    childFriendlyGoal: 'Set up unstoppable two-target traps!',
    difficultyTier: 3,
    prerequisites: ['FORK'],
    puzzleThemes: ['DOUBLE_ATTACK'],
    lessonCategories: ['TACTICS'],
  },
  PIN: {
    id: 'PIN',
    name: 'Pin Tactics',
    category: 'TACTICAL',
    description: 'Freeze an opponent piece against a more valuable piece behind it.',
    childFriendlyGoal: 'Freeze enemy defenders in place with Pins!',
    difficultyTier: 2,
    prerequisites: ['TACTICS'],
    puzzleThemes: ['PIN'],
    lessonCategories: ['TACTICS'],
  },
  SKEWER: {
    id: 'SKEWER',
    name: 'Skewer Tactics',
    category: 'TACTICAL',
    description: 'Force a high-value enemy piece out of the way to capture behind it.',
    childFriendlyGoal: 'Drive big pieces back to win what hides behind!',
    difficultyTier: 2,
    prerequisites: ['PIN'],
    puzzleThemes: ['SKEWER'],
    lessonCategories: ['TACTICS'],
  },
  DISCOVERY: {
    id: 'DISCOVERY',
    name: 'Discovered Attacks',
    category: 'TACTICAL',
    description: 'Move a blocking piece to unleash a hidden battery attack.',
    childFriendlyGoal: 'Reveal surprise attacks from hiding pieces!',
    difficultyTier: 3,
    prerequisites: ['PIN'],
    puzzleThemes: ['DISCOVERED_ATTACK'],
    lessonCategories: ['TACTICS'],
  },
  DEFENSE: {
    id: 'DEFENSE',
    name: 'Defensive & Deflection Vision',
    category: 'TACTICAL',
    description: 'Deflect overworked defenders and protect vulnerable pieces.',
    childFriendlyGoal: 'Spot dangers early and outsmart defenders!',
    difficultyTier: 2,
    prerequisites: ['KING_SAFETY'],
    puzzleThemes: ['DEFLECTION'],
    lessonCategories: ['STRATEGY'],
  },
  CALCULATION: {
    id: 'CALCULATION',
    name: 'Deep Calculation',
    category: 'STRATEGIC',
    description: 'Visualize two-move forcing sequences before touching a piece.',
    childFriendlyGoal: 'Look two moves ahead like a strategist!',
    difficultyTier: 3,
    prerequisites: ['FORK', 'CHECKMATE'],
    puzzleThemes: ['MATE_IN_TWO'],
    lessonCategories: ['STRATEGY'],
  },
  ENDGAME: {
    id: 'ENDGAME',
    name: 'Endgame Technique',
    category: 'ENDGAME',
    description: 'Activate the King and convert small advantages cleanly.',
    childFriendlyGoal: 'Turn late-game advantages into calm wins!',
    difficultyTier: 2,
    prerequisites: ['CHECKMATE'],
    puzzleThemes: [],
    lessonCategories: ['ENDGAMES'],
  },
  PAWN_ENDGAME: {
    id: 'PAWN_ENDGAME',
    name: 'Pawn Endgames',
    category: 'ENDGAME',
    description: 'Master opposition, passed pawns, and promotion races.',
    childFriendlyGoal: 'March your Pawns safely to become Queens!',
    difficultyTier: 3,
    prerequisites: ['ENDGAME'],
    puzzleThemes: [],
    lessonCategories: ['ENDGAMES'],
  },
  BASIC_MATE: {
    id: 'BASIC_MATE',
    name: 'Basic Checkmates',
    category: 'ENDGAME',
    description: 'Finish Queen+King and Rook+King checkmates accurately.',
    childFriendlyGoal: 'Corner the lone King smoothly!',
    difficultyTier: 2,
    prerequisites: ['CHECKMATE'],
    puzzleThemes: ['CHECKMATE'],
    lessonCategories: ['ENDGAMES'],
  },
  STRATEGY: {
    id: 'STRATEGY',
    name: 'Strategic Planning',
    category: 'STRATEGIC',
    description: 'Improve your worst piece, target weak squares, and form long-term plans.',
    childFriendlyGoal: 'Give every piece on your team a strong job!',
    difficultyTier: 3,
    prerequisites: ['OPENING', 'TACTICS'],
    puzzleThemes: ['PATTERN_RECOGNITION'],
    lessonCategories: ['STRATEGY', 'PATTERN_RECOGNITION'],
  },
};

export function isValidSkillId(skillId: string): skillId is SkillId {
  return Object.prototype.hasOwnProperty.call(SKILL_TAXONOMY, skillId);
}

/**
 * Derive authoritative skill IDs for a puzzle without requiring manual backfill
 * on existing seeded Puzzle documents.
 */
export function getPuzzleSkills(puzzle: {
  skills?: string[];
  theme: PuzzleTheme;
  difficulty: number;
  title?: string;
}): SkillId[] {
  if (Array.isArray(puzzle.skills) && puzzle.skills.length > 0) {
    const valid = puzzle.skills.filter(isValidSkillId);
    if (valid.length > 0) return Array.from(new Set(valid));
  }

  const skills: SkillId[] = [];
  switch (puzzle.theme) {
    case 'FORK':
      skills.push(puzzle.difficulty >= 1100 ? 'ADVANCED_FORK' : 'FORK');
      if (!skills.includes('FORK')) skills.push('FORK');
      break;
    case 'DOUBLE_ATTACK':
      skills.push('ADVANCED_FORK', 'FORK');
      break;
    case 'PIN':
      skills.push('PIN');
      break;
    case 'SKEWER':
      skills.push('SKEWER');
      break;
    case 'DISCOVERED_ATTACK':
      skills.push('DISCOVERY');
      break;
    case 'DEFLECTION':
      skills.push('DEFENSE');
      break;
    case 'CHECKMATE':
    case 'MATE_IN_ONE':
      skills.push('CHECKMATE');
      break;
    case 'MATE_IN_TWO':
      skills.push('CALCULATION', 'CHECKMATE');
      break;
    case 'PATTERN_RECOGNITION':
      skills.push('TACTICS', 'CHECKMATE');
      break;
    case 'TACTICAL':
    default:
      skills.push('TACTICS');
      break;
  }

  if (puzzle.difficulty >= 1000 && !skills.includes('CALCULATION')) {
    skills.push('CALCULATION');
  }

  return Array.from(new Set(skills));
}

/**
 * Derive authoritative skill IDs for a lesson from explicit metadata or
 * existing category/slug/difficulty conventions.
 */
export function getLessonSkills(lesson: {
  skills?: string[];
  category: LessonCategory;
  difficulty: LessonDifficulty;
  slug?: string;
  title?: string;
}): SkillId[] {
  if (Array.isArray(lesson.skills) && lesson.skills.length > 0) {
    const valid = lesson.skills.filter(isValidSkillId);
    if (valid.length > 0) return Array.from(new Set(valid));
  }

  const text = `${lesson.slug || ''} ${lesson.title || ''}`.toLowerCase();
  const skills: SkillId[] = [];

  if (text.includes('fork')) skills.push('FORK');
  if (text.includes('pin')) skills.push('PIN');
  if (text.includes('skewer')) skills.push('SKEWER');
  if (text.includes('discover')) skills.push('DISCOVERY');
  if (text.includes('mate') || text.includes('check')) skills.push('CHECKMATE');
  if (text.includes('castle') || text.includes('safety')) skills.push('KING_SAFETY');
  if (text.includes('pawn')) skills.push('PAWN_ENDGAME');
  if (text.includes('defen')) skills.push('DEFENSE');

  switch (lesson.category) {
    case 'CHESS_BASICS':
      skills.push('CENTER_CONTROL', 'OPENING');
      break;
    case 'PIECE_MOVEMENT':
      skills.push('DEVELOPMENT', 'MATERIAL');
      break;
    case 'OPENINGS':
      skills.push('OPENING', 'CENTER_CONTROL', 'KING_SAFETY');
      break;
    case 'TACTICS':
      skills.push('TACTICS');
      break;
    case 'ENDGAMES':
      skills.push('ENDGAME', 'BASIC_MATE');
      break;
    case 'PATTERN_RECOGNITION':
      skills.push('TACTICS', 'CHECKMATE');
      break;
    case 'STRATEGY':
      skills.push('STRATEGY', 'CALCULATION');
      break;
  }

  if (lesson.difficulty === 'ADVANCED' && !skills.includes('CALCULATION')) {
    skills.push('CALCULATION');
  }

  return Array.from(new Set(skills));
}
