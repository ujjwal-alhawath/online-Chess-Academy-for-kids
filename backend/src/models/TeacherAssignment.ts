import { Schema, model, Document, Model, Types } from 'mongoose';

export type AssignmentContentType = 'LESSON' | 'PUZZLE';
export type AssignmentStatus = 'ACTIVE' | 'ARCHIVED';

export interface ITeacherAssignment extends Document {
  teacherId: Types.ObjectId;
  classId: Types.ObjectId;
  contentType: AssignmentContentType;
  lessonId?: Types.ObjectId | null;
  puzzleId?: Types.ObjectId | null;
  title: string;
  description: string;
  dueAt?: Date | null;
  publishedAt: Date;
  status: AssignmentStatus;
  createdAt: Date;
  updatedAt: Date;
}

const teacherAssignmentSchema = new Schema<ITeacherAssignment>(
  {
    teacherId: {
      type: Schema.Types.ObjectId,
      ref: 'TeacherProfile',
      required: [true, 'Teacher profile reference is required'],
      index: true,
    },
    classId: {
      type: Schema.Types.ObjectId,
      ref: 'TeacherClass',
      required: [true, 'Class reference is required'],
      index: true,
    },
    contentType: {
      type: String,
      enum: ['LESSON', 'PUZZLE'],
      required: [true, 'Assignment content type is required'],
    },
    lessonId: {
      type: Schema.Types.ObjectId,
      ref: 'Lesson',
      default: null,
      index: true,
    },
    puzzleId: {
      type: Schema.Types.ObjectId,
      ref: 'Puzzle',
      default: null,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Assignment title is required'],
      trim: true,
      minlength: [2, 'Assignment title must be at least 2 characters'],
      maxlength: [120, 'Assignment title cannot exceed 120 characters'],
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: [500, 'Assignment description cannot exceed 500 characters'],
    },
    dueAt: {
      type: Date,
      default: null,
    },
    publishedAt: {
      type: Date,
      default: Date.now,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'ARCHIVED'],
      default: 'ACTIVE',
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

teacherAssignmentSchema.index({ classId: 1, status: 1, publishedAt: -1 });
teacherAssignmentSchema.index({ teacherId: 1, status: 1, createdAt: -1 });

export const TeacherAssignment: Model<ITeacherAssignment> = model<ITeacherAssignment>(
  'TeacherAssignment',
  teacherAssignmentSchema
);
