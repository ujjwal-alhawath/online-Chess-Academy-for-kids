import { z } from 'zod';

const objectIdString = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier format');

export const createClassSchema = z.object({
  name: z
    .string({ required_error: 'Class name is required' })
    .trim()
    .min(2, 'Class name must be at least 2 characters')
    .max(80, 'Class name cannot exceed 80 characters'),
  description: z
    .string()
    .trim()
    .max(400, 'Description cannot exceed 400 characters')
    .optional()
    .default(''),
  gradeLevel: z
    .string()
    .trim()
    .max(40, 'Grade level cannot exceed 40 characters')
    .optional()
    .default('All Ages'),
});

export const updateClassSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Class name must be at least 2 characters')
    .max(80, 'Class name cannot exceed 80 characters')
    .optional(),
  description: z
    .string()
    .trim()
    .max(400, 'Description cannot exceed 400 characters')
    .optional(),
  gradeLevel: z
    .string()
    .trim()
    .max(40, 'Grade level cannot exceed 40 characters')
    .optional(),
  isActive: z.boolean().optional(),
  regenerateJoinCode: z.boolean().optional(),
});

export const addStudentToClassSchema = z
  .object({
    studentId: objectIdString.optional(),
    username: z
      .string()
      .trim()
      .min(2, 'Username must be at least 2 characters')
      .max(40, 'Username cannot exceed 40 characters')
      .optional(),
  })
  .refine((data) => Boolean(data.studentId || data.username), {
    message: 'Provide either studentId or username to add a student',
  });

export const joinClassSchema = z.object({
  joinCode: z
    .string({ required_error: 'Class join code is required' })
    .trim()
    .min(4, 'Join code must be at least 4 characters')
    .max(20, 'Join code cannot exceed 20 characters')
    .transform((v) => v.toUpperCase()),
});

export const createAssignmentSchema = z
  .object({
    classId: objectIdString,
    contentType: z.enum(['LESSON', 'PUZZLE'], {
      required_error: 'Content type must be LESSON or PUZZLE',
    }),
    lessonId: objectIdString.optional().nullable(),
    puzzleId: objectIdString.optional().nullable(),
    title: z
      .string()
      .trim()
      .min(2, 'Title must be at least 2 characters')
      .max(120, 'Title cannot exceed 120 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .max(500, 'Description cannot exceed 500 characters')
      .optional()
      .default(''),
    dueAt: z
      .string()
      .datetime({ message: 'dueAt must be a valid ISO date string' })
      .optional()
      .nullable(),
  })
  .refine(
    (data) =>
      (data.contentType === 'LESSON' && Boolean(data.lessonId)) ||
      (data.contentType === 'PUZZLE' && Boolean(data.puzzleId)),
    {
      message: 'Provide lessonId for LESSON assignments or puzzleId for PUZZLE assignments',
    }
  );

export const updateAssignmentSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'Title must be at least 2 characters')
    .max(120, 'Title cannot exceed 120 characters')
    .optional(),
  description: z
    .string()
    .trim()
    .max(500, 'Description cannot exceed 500 characters')
    .optional(),
  dueAt: z
    .string()
    .datetime({ message: 'dueAt must be a valid ISO date string' })
    .optional()
    .nullable(),
  status: z.enum(['ACTIVE', 'ARCHIVED']).optional(),
});
