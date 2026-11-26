import { Schema, model, Document, Model, Types } from 'mongoose';

export interface ITeacherClass extends Document {
  teacherId: Types.ObjectId;
  name: string;
  description: string;
  gradeLevel: string;
  joinCode: string;
  studentIds: Types.ObjectId[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const teacherClassSchema = new Schema<ITeacherClass>(
  {
    teacherId: {
      type: Schema.Types.ObjectId,
      ref: 'TeacherProfile',
      required: [true, 'Teacher profile reference is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Class name is required'],
      trim: true,
      minlength: [2, 'Class name must be at least 2 characters'],
      maxlength: [80, 'Class name cannot exceed 80 characters'],
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: [400, 'Description cannot exceed 400 characters'],
    },
    gradeLevel: {
      type: String,
      default: 'All Ages',
      trim: true,
      maxlength: [40, 'Grade level cannot exceed 40 characters'],
    },
    joinCode: {
      type: String,
      required: [true, 'Class join code is required'],
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    studentIds: [
      {
        type: Schema.Types.ObjectId,
        ref: 'StudentProfile',
      },
    ],
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

teacherClassSchema.index({ teacherId: 1, isActive: 1, createdAt: -1 });
teacherClassSchema.index({ studentIds: 1 });

export const TeacherClass: Model<ITeacherClass> = model<ITeacherClass>(
  'TeacherClass',
  teacherClassSchema
);
