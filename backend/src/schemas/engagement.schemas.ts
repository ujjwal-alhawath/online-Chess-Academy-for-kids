import { z } from 'zod';

const objectIdString = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier format');

export const submitReflectionSchema = z
  .object({
    mood: z.enum(
      ['CONFIDENT', 'GOOD', 'HAPPY', 'OKAY', 'DIFFICULT', 'NERVOUS', 'FRUSTRATED', 'DISAPPOINTED'],
      { required_error: 'Please select how the activity felt' }
    ),
    activityType: z.enum(['GAME', 'LESSON', 'PUZZLE', 'GENERAL']).optional().default('GENERAL'),
    gameId: objectIdString.optional().nullable(),
    lessonId: objectIdString.optional().nullable(),
    puzzleId: objectIdString.optional().nullable(),
    eventTag: z
      .enum([
        'MADE_MISTAKE',
        'LOST_PIECE',
        'STRONG_OPPONENT',
        'BECAME_NERVOUS',
        'STAYED_CALM',
        'GREAT_MOVE',
      ])
      .optional()
      .default('STAYED_CALM'),
    didWell: z.string().trim().max(300).optional().default(''),
    lessonLearned: z.string().trim().max(300).optional().default(''),
    nextGoal: z.string().trim().max(300).optional().default(''),
    sessionId: z.string().trim().max(80).optional().default('dashboard'),
  })
  .strict();
