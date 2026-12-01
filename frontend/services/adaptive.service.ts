import { apiClient } from '../lib/api';
import {
  AdaptiveLearningPathResponse,
  AdaptiveMasteryResponse,
  AdaptiveNextResponse,
  AdaptiveRecommendationsResponse,
  AdaptiveWeaknessItem,
} from '../types/adaptive.types';

export const AdaptiveService = {
  async getNextRecommendation(): Promise<AdaptiveNextResponse> {
    return apiClient<AdaptiveNextResponse>('/students/adaptive/next');
  },

  async getRecommendations(limit = 4): Promise<AdaptiveRecommendationsResponse> {
    return apiClient<AdaptiveRecommendationsResponse>(
      `/students/adaptive/recommendations?limit=${limit}`
    );
  },

  async getMastery(): Promise<AdaptiveMasteryResponse> {
    return apiClient<AdaptiveMasteryResponse>('/students/adaptive/mastery');
  },

  async getWeaknesses(): Promise<{ success: boolean; weaknesses: AdaptiveWeaknessItem[] }> {
    return apiClient<{ success: boolean; weaknesses: AdaptiveWeaknessItem[] }>(
      '/students/adaptive/weaknesses'
    );
  },

  async getLearningPath(): Promise<AdaptiveLearningPathResponse> {
    return apiClient<AdaptiveLearningPathResponse>('/students/adaptive/learning-path');
  },
};
