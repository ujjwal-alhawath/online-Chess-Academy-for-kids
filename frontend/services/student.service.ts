import { apiClient } from '../lib/api';
import {
  StudentDashboardResponse,
  DailyChallengeDTO,
  StudentClassItem,
  StudentAssignmentItem,
} from '../types/student.types';

export const StudentService = {
  /**
   * Fetch complete student dashboard data
   */
  async getDashboard(): Promise<StudentDashboardResponse> {
    return apiClient<StudentDashboardResponse>('/students/dashboard');
  },

  /**
   * Fetch today's daily challenge
   */
  async getDailyChallenge(): Promise<{
    success: boolean;
    challenge: DailyChallengeDTO | null;
    message?: string;
  }> {
    return apiClient<{
      success: boolean;
      challenge: DailyChallengeDTO | null;
      message?: string;
    }>('/students/daily-challenge');
  },

  async getClasses(): Promise<{ success: boolean; classes: StudentClassItem[] }> {
    return apiClient<{ success: boolean; classes: StudentClassItem[] }>('/students/classes');
  },

  async joinClass(joinCode: string): Promise<{
    success: boolean;
    message: string;
    class: { classId: string; name: string; teacherName: string };
  }> {
    return apiClient('/students/classes/join', {
      method: 'POST',
      body: JSON.stringify({ joinCode }),
    });
  },

  async leaveClass(classId: string): Promise<{ success: boolean; leftClassId: string }> {
    return apiClient(`/students/classes/${classId}/leave`, {
      method: 'POST',
    });
  },

  async getAssignments(): Promise<{
    success: boolean;
    assignments: StudentAssignmentItem[];
  }> {
    return apiClient<{ success: boolean; assignments: StudentAssignmentItem[] }>(
      '/students/assignments'
    );
  },
};

