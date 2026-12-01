import { apiClient } from '../lib/api';
import {
  StudentFeelingChoice,
  SubmitReflectionResponse,
} from '../types/adaptive.types';

export const EngagementService = {
  async submitReflection(input: {
    mood: StudentFeelingChoice;
    activityType?: 'GAME' | 'LESSON' | 'PUZZLE' | 'GENERAL';
    gameId?: string | null;
    lessonId?: string | null;
    puzzleId?: string | null;
    didWell?: string;
    lessonLearned?: string;
    nextGoal?: string;
  }): Promise<SubmitReflectionResponse> {
    return apiClient<SubmitReflectionResponse>('/students/engagement/reflection', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async getCurrentEngagement(): Promise<{
    success: boolean;
    engagement: {
      state: string;
      stateLabel: string;
      childFriendlyMessage: string;
      source: string;
      observedAt: string;
      expiresAt: string;
    };
  }> {
    return apiClient('/students/engagement/current');
  },
};
