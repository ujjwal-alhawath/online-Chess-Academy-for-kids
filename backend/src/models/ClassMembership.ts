import { Schema, model, Document, Model, Types } from 'mongoose';

export type MembershipAddedBy = 'JOIN_CODE' | 'TEACHER';

export interface IClassMembership extends Document {
  classId: Types.ObjectId;
  studentId: Types.ObjectId;
  joinedAt: Date;
  addedBy: MembershipAddedBy;
  createdAt: Date;
  updatedAt: Date;
}

const classMembershipSchema = new Schema<IClassMembership>(
  {
    classId: {
      type: Schema.Types.ObjectId,
      ref: 'TeacherClass',
      required: [true, 'Class reference is required'],
      index: true,
    },
    studentId: {
      type: Schema.Types.ObjectId,
      ref: 'StudentProfile',
      required: [true, 'Student reference is required'],
      index: true,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
    addedBy: {
      type: String,
      enum: ['JOIN_CODE', 'TEACHER'],
      default: 'JOIN_CODE',
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate membership of the same student in the same class at DB level
classMembershipSchema.index({ classId: 1, studentId: 1 }, { unique: true });
classMembershipSchema.index({ studentId: 1, joinedAt: -1 });

export const ClassMembership: Model<IClassMembership> = model<IClassMembership>(
  'ClassMembership',
  classMembershipSchema
);
