import { apiClient } from '../lib/api';
import {
  CurriculumOptionsResponse,
  SafeStudentDetailResponse,
  TeacherAssignmentSummary,
  TeacherClassDetailResponse,
  TeacherClassSummary,
  TeacherDashboardResponse,
} from '../types/teacher.types';

export const TeacherService = {
  async getDashboard(): Promise<TeacherDashboardResponse> {
    return apiClient<TeacherDashboardResponse>('/teacher/dashboard');
  },

  async getCurriculumOptions(): Promise<CurriculumOptionsResponse> {
    return apiClient<CurriculumOptionsResponse>('/teacher/curriculum');
  },

  async listClasses(): Promise<{ success: boolean; classes: TeacherClassSummary[] }> {
    return apiClient<{ success: boolean; classes: TeacherClassSummary[] }>('/teacher/classes');
  },

  async createClass(input: {
    name: string;
    description?: string;
    gradeLevel?: string;
  }): Promise<{ success: boolean; class: TeacherClassSummary }> {
    return apiClient('/teacher/classes', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async getClassDetail(classId: string): Promise<TeacherClassDetailResponse> {
    return apiClient<TeacherClassDetailResponse>(`/teacher/classes/${classId}`);
  },

  async updateClass(
    classId: string,
    input: {
      name?: string;
      description?: string;
      gradeLevel?: string;
      isActive?: boolean;
      regenerateJoinCode?: boolean;
    }
  ): Promise<{ success: boolean; class: TeacherClassSummary }> {
    return apiClient(`/teacher/classes/${classId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  async archiveClass(classId: string): Promise<{ success: boolean; class: TeacherClassSummary }> {
    return apiClient(`/teacher/classes/${classId}`, {
      method: 'DELETE',
    });
  },

  async addStudentToClass(
    classId: string,
    input: { studentId?: string; username?: string }
  ): Promise<{ success: boolean; message: string }> {
    return apiClient(`/teacher/classes/${classId}/students`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async removeStudentFromClass(
    classId: string,
    studentId: string
  ): Promise<{ success: boolean; removedStudentId: string }> {
    return apiClient(`/teacher/classes/${classId}/students/${studentId}`, {
      method: 'DELETE',
    });
  },

  async getStudentDetail(studentId: string): Promise<SafeStudentDetailResponse> {
    return apiClient<SafeStudentDetailResponse>(`/teacher/students/${studentId}`);
  },

  async listAssignments(
    classId?: string
  ): Promise<{ success: boolean; assignments: TeacherAssignmentSummary[] }> {
    const q = classId ? `?classId=${encodeURIComponent(classId)}` : '';
    return apiClient<{ success: boolean; assignments: TeacherAssignmentSummary[] }>(
      `/teacher/assignments${q}`
    );
  },

  async createAssignment(input: {
    classId: string;
    contentType: 'LESSON' | 'PUZZLE';
    lessonId?: string | null;
    puzzleId?: string | null;
    title?: string;
    description?: string;
    dueAt?: string | null;
  }): Promise<{ success: boolean; assignment: TeacherAssignmentSummary }> {
    return apiClient('/teacher/assignments', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async updateAssignment(
    assignmentId: string,
    input: {
      title?: string;
      description?: string;
      dueAt?: string | null;
      status?: 'ACTIVE' | 'ARCHIVED';
    }
  ): Promise<{ success: boolean; assignment: TeacherAssignmentSummary }> {
    return apiClient(`/teacher/assignments/${assignmentId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  async deleteAssignment(assignmentId: string): Promise<{ success: boolean }> {
    return apiClient(`/teacher/assignments/${assignmentId}`, {
      method: 'DELETE',
    });
  },
};
