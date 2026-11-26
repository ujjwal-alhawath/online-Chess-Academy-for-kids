import { apiClient } from '../lib/api';
import { ParentChildSummary, ParentDashboardResponse } from '../types/parent.types';
import { SafeStudentDetailResponse } from '../types/teacher.types';

export const ParentService = {
  async getDashboard(): Promise<ParentDashboardResponse> {
    return apiClient<ParentDashboardResponse>('/parent/dashboard');
  },

  async getChildren(): Promise<{ success: boolean; children: ParentChildSummary[] }> {
    return apiClient<{ success: boolean; children: ParentChildSummary[] }>('/parent/children');
  },

  async getChildDetail(studentId: string): Promise<SafeStudentDetailResponse> {
    return apiClient<SafeStudentDetailResponse>(`/parent/children/${studentId}`);
  },

  async linkChild(parentLinkCode: string): Promise<{
    success: boolean;
    message: string;
  }> {
    return apiClient('/parent/children/link', {
      method: 'POST',
      body: JSON.stringify({ parentLinkCode }),
    });
  },

  async unlinkChild(studentId: string): Promise<{
    success: boolean;
    message: string;
    unlinkedStudentId: string;
  }> {
    return apiClient(`/parent/children/${studentId}`, {
      method: 'DELETE',
    });
  },
};
