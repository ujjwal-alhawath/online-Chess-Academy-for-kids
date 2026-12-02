import { Types } from 'mongoose';
import { z } from 'zod';

const numericStringSchema = (label: string, min = 0, max = 5000) =>
  z
    .string()
    .regex(/^\d+$/, `${label} must be a non-negative integer`)
    .transform((val) => parseInt(val, 10))
    .refine((n) => n >= min && n <= max, `${label} must be between ${min} and ${max}`);

export const puzzleQuerySchema = z.object({
  theme: z
    .enum([
      'FORK',
      'PIN',
      'SKEWER',
      'CHECKMATE',
      'DEFLECTION',
      'PATTERN_RECOGNITION',
      'DISCOVERED_ATTACK',
      'DOUBLE_ATTACK',
      'MATE_IN_ONE',
      'MATE_IN_TWO',
      'TACTICAL',
    ])
    .optional(),
  minDifficulty: numericStringSchema('minDifficulty', 200, 3000).optional(),
  maxDifficulty: numericStringSchema('maxDifficulty', 200, 3000).optional(),
  lessonId: z
    .string()
    .refine((val) => Types.ObjectId.isValid(val), 'Invalid lessonId format')
    .optional(),
  page: numericStringSchema('page', 1, 10000).optional(),
  limit: numericStringSchema('limit', 1, 50).optional(),
});

export const paginationQuerySchema = z.object({
  page: numericStringSchema('page', 1, 10000).optional(),
  limit: numericStringSchema('limit', 1, 50).optional(),
});

export const puzzleMoveSchema = z
  .object({
    from: z.string().regex(/^[a-h][1-8]$/, 'Square must be in standard algebraic notation (e.g. e2)'),
    to: z.string().regex(/^[a-h][1-8]$/, 'Square must be in standard algebraic notation (e.g. e4)'),
    promotion: z.enum(['q', 'r', 'b', 'n']).optional(),
  })
  .strict();

export type PuzzleMoveInput = z.infer<typeof puzzleMoveSchema>;
