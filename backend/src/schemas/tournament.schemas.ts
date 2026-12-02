import { z } from 'zod';

export const createTournamentSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, 'Tournament name must be at least 3 characters')
    .max(100, 'Tournament name cannot exceed 100 characters'),
  description: z
    .string()
    .trim()
    .max(500, 'Description cannot exceed 500 characters')
    .optional()
    .default(''),
  format: z.enum(['SINGLE_ELIMINATION']).optional().default('SINGLE_ELIMINATION'),
  maxParticipants: z
    .number()
    .int()
    .min(2, 'Tournament must allow at least 2 participants')
    .max(256, 'Tournament cannot exceed 256 participants')
    .optional()
    .default(16),
  timeControl: z
    .string()
    .trim()
    .regex(/^\d+\+\d+$/, 'Time control must be in format "minutes+increment" (e.g. "10+0")')
    .optional()
    .default('10+0'),
  status: z.enum(['DRAFT', 'REGISTRATION_OPEN']).optional().default('DRAFT'),
  registrationStartAt: z.union([z.string(), z.date()]).optional(),
  registrationEndAt: z.union([z.string(), z.date()]).optional(),
  startAt: z.union([z.string(), z.date()]).optional(),
});

export type CreateTournamentInput = z.infer<typeof createTournamentSchema>;

export const tournamentQuerySchema = z.object({
  status: z
    .enum(['ALL', 'DRAFT', 'REGISTRATION_OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'])
    .optional(),
  page: z
    .string()
    .optional()
    .transform((val) => (val ? Math.max(1, parseInt(val, 10) || 1) : 1)),
  limit: z
    .string()
    .optional()
    .transform((val) => (val ? Math.min(50, Math.max(1, parseInt(val, 10) || 20)) : 20)),
});
