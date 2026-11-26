import { apiClient } from '../lib/api';
import {
  TournamentDTO,
  TournamentParticipantDTO,
  TournamentBracketDTO,
  TournamentMatchDTO,
  TournamentStandingRow,
  CreateTournamentPayload,
} from '../types/tournament.types';
import { GameDTO } from '../types/chess.types';

export const TournamentService = {
  async list(status?: string): Promise<{ success: boolean; tournaments: TournamentDTO[] }> {
    const query = status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '';
    return apiClient<{ success: boolean; tournaments: TournamentDTO[] }>(`/tournaments${query}`);
  },

  async create(payload: CreateTournamentPayload): Promise<{ success: boolean; tournament: TournamentDTO }> {
    return apiClient<{ success: boolean; tournament: TournamentDTO }>('/tournaments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getById(id: string): Promise<{
    success: boolean;
    tournament: TournamentDTO;
    isRegistered: boolean;
    myParticipant: TournamentParticipantDTO | null;
    myActiveMatch: TournamentMatchDTO | null;
  }> {
    return apiClient(`/tournaments/${id}`);
  },

  async openRegistration(id: string): Promise<{ success: boolean; tournament: TournamentDTO }> {
    return apiClient(`/tournaments/${id}/open-registration`, { method: 'POST' });
  },

  async closeRegistration(id: string): Promise<{ success: boolean; tournament: TournamentDTO }> {
    return apiClient(`/tournaments/${id}/close-registration`, { method: 'POST' });
  },

  async register(id: string): Promise<{ success: boolean; message: string }> {
    return apiClient(`/tournaments/${id}/register`, { method: 'POST' });
  },

  async unregister(id: string): Promise<{ success: boolean; message: string }> {
    return apiClient(`/tournaments/${id}/unregister`, { method: 'POST' });
  },

  async start(id: string): Promise<{ success: boolean; tournament: TournamentDTO }> {
    return apiClient(`/tournaments/${id}/start`, { method: 'POST' });
  },

  async cancel(id: string): Promise<{ success: boolean; tournament: TournamentDTO }> {
    return apiClient(`/tournaments/${id}/cancel`, { method: 'POST' });
  },

  async getParticipants(id: string): Promise<{ success: boolean; participants: TournamentParticipantDTO[] }> {
    return apiClient(`/tournaments/${id}/participants`);
  },

  async getBracket(id: string): Promise<{ success: boolean; bracket: TournamentBracketDTO }> {
    return apiClient(`/tournaments/${id}/bracket`);
  },

  async getMatches(id: string): Promise<{ success: boolean; matches: TournamentMatchDTO[] }> {
    return apiClient(`/tournaments/${id}/matches`);
  },

  async startMatchGame(
    tournamentId: string,
    matchId: string
  ): Promise<{ success: boolean; match: TournamentMatchDTO; game: GameDTO }> {
    return apiClient(`/tournaments/${tournamentId}/matches/${matchId}/start`, {
      method: 'POST',
    });
  },

  async getStandings(id: string): Promise<{ success: boolean; standings: TournamentStandingRow[] }> {
    return apiClient(`/tournaments/${id}/standings`);
  },
};
