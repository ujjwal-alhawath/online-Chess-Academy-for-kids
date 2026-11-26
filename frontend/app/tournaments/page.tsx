'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Crown,
  Trophy,
  Users,
  Calendar,
  Clock,
  ArrowRight,
  LayoutDashboard,
  Plus,
  Swords,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { TournamentService } from '@/services/tournament.service';
import { TournamentDTO, TournamentStatus } from '@/types/tournament.types';

const STATUS_BADGES: Record<TournamentStatus, { label: string; style: string }> = {
  DRAFT: { label: 'Draft', style: 'bg-slate-100 text-slate-600 border-slate-200' },
  REGISTRATION_OPEN: {
    label: 'Registration Open',
    style: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  },
  REGISTRATION_CLOSED: {
    label: 'Registration Closed',
    style: 'bg-amber-100 text-amber-800 border-amber-300',
  },
  IN_PROGRESS: {
    label: 'In Progress',
    style: 'bg-brand-100 text-brand-800 border-brand-300',
  },
  COMPLETED: {
    label: 'Completed',
    style: 'bg-purple-100 text-purple-800 border-purple-300',
  },
  CANCELLED: {
    label: 'Cancelled',
    style: 'bg-rose-100 text-rose-700 border-rose-200',
  },
};

export default function TournamentsListPage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();

  const [tournaments, setTournaments] = useState<TournamentDTO[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Admin / Teacher Create Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newMaxParticipants, setNewMaxParticipants] = useState(8);
  const [newTimeControl, setNewTimeControl] = useState('10+0');
  const [newInitialStatus, setNewInitialStatus] = useState<'DRAFT' | 'REGISTRATION_OPEN'>('REGISTRATION_OPEN');
  const [isCreating, setIsCreating] = useState(false);

  const canManageTournaments = user?.role === 'ADMIN' || user?.role === 'TEACHER';

  const loadTournaments = useCallback(async () => {
    try {
      setIsLoading(true);
      setErrorMsg(null);
      const res = await TournamentService.list(statusFilter);
      if (res.success) {
        setTournaments(res.tournaments);
      } else {
        setErrorMsg('Failed to load tournaments');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not fetch tournaments');
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    if (!isAuthLoading && !user) {
      router.push('/login');
    }
  }, [user, isAuthLoading, router]);

  useEffect(() => {
    if (user) {
      loadTournaments();
    }
  }, [user, loadTournaments]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || isCreating) return;
    setIsCreating(true);
    setErrorMsg(null);

    try {
      const res = await TournamentService.create({
        name: newName.trim(),
        description: newDescription.trim(),
        maxParticipants: newMaxParticipants,
        timeControl: newTimeControl,
        status: newInitialStatus,
      });

      if (res.success && res.tournament) {
        setShowCreateModal(false);
        setNewName('');
        setNewDescription('');
        router.push(`/tournaments/${res.tournament._id}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create tournament');
    } finally {
      setIsCreating(false);
    }
  };

  if (isAuthLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-12 h-12 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/70 pb-16">
      {/* Header */}
      <header className="bg-white border-b border-slate-200/80 sticky top-0 z-40 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-18 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-brand-600 to-indigo-600 flex items-center justify-center text-white shadow-md">
              <Crown className="w-5 h-5 fill-current text-amber-300" />
            </div>
            <div>
              <span className="font-black text-slate-900 text-lg leading-tight block">
                Kids Chess <span className="text-brand-600">Academy</span>
              </span>
              <span className="text-[10px] font-bold text-slate-400 block -mt-0.5">
                Tournament Arena
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            <Link
              href="/play"
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition-colors"
            >
              <Swords className="w-3.5 h-3.5" />
              <span>Play Chess</span>
            </Link>

            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black text-white bg-slate-900 hover:bg-slate-800 shadow-sm transition-colors"
            >
              <LayoutDashboard className="w-3.5 h-3.5 text-amber-400" />
              <span>Dashboard</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 space-y-8">
        {/* Title & Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-black uppercase tracking-wider">
              <Trophy className="w-3.5 h-3.5" />
              <span>Single-Elimination Cups</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Academy Tournaments
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 font-medium">
              Join bracketed competitions, play live timed matches, and win the academy trophy.
            </p>
          </div>

          {canManageTournaments && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-black shadow-md shadow-brand-500/25 transition-all self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              <span>Create Tournament</span>
            </button>
          )}
        </div>

        {/* Status Filter Tabs */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'ALL', label: 'All Tournaments' },
            { id: 'REGISTRATION_OPEN', label: 'Registration Open' },
            { id: 'IN_PROGRESS', label: 'In Progress' },
            { id: 'COMPLETED', label: 'Completed' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold border transition-colors ${
                statusFilter === tab.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold text-center">
            {errorMsg}
          </div>
        )}

        {/* Tournament Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-pulse">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-64 bg-slate-200 rounded-3xl" />
            ))}
          </div>
        ) : tournaments.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-500 border border-amber-200 flex items-center justify-center mx-auto text-2xl">
              🏆
            </div>
            <h3 className="font-black text-slate-900 text-lg">No Tournaments Found</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              There are currently no tournaments matching this filter. Check back soon or practice in the arena!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {tournaments.map((t) => {
              const badge = STATUS_BADGES[t.status] || STATUS_BADGES.DRAFT;
              return (
                <div
                  key={t._id}
                  className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full border ${badge.style}`}
                      >
                        {badge.label}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{t.timeControl}</span>
                      </span>
                    </div>

                    <div>
                      <h3 className="font-black text-slate-900 text-lg leading-snug">{t.name}</h3>
                      {t.description && (
                        <p className="text-xs text-slate-500 font-medium mt-1 line-clamp-2">
                          {t.description}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2 pt-3 border-t border-slate-100 text-xs text-slate-600 font-medium">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-slate-500">
                          <Users className="w-3.5 h-3.5" />
                          <span>Participants</span>
                        </span>
                        <span className="font-black text-slate-900">
                          {t.participantCount ?? 0} / {t.maxParticipants}
                        </span>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-slate-500">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Reg. Deadline</span>
                        </span>
                        <span className="font-bold text-slate-700">
                          {new Date(t.registrationEndAt).toLocaleDateString()}
                        </span>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-slate-500">
                          <Trophy className="w-3.5 h-3.5 text-amber-500" />
                          <span>Start Date</span>
                        </span>
                        <span className="font-bold text-slate-700">
                          {new Date(t.startAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>

                    {t.status === 'COMPLETED' && t.winner && (
                      <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between text-xs">
                        <span className="font-bold text-amber-800">🏆 Champion</span>
                        <span className="font-black text-slate-900">{t.winner.displayName}</span>
                      </div>
                    )}
                  </div>

                  <Link
                    href={`/tournaments/${t._id}`}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-3 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition-colors"
                  >
                    <span>View Tournament</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Admin/Teacher Create Modal */}
      {showCreateModal && canManageTournaments && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-slate-900 text-lg">Create Single-Elimination Cup</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">Tournament Name</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Junior Knight Rapid Cup"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">Description</label>
                <textarea
                  rows={2}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Friendly academy knock-out event for all students."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">Max Players</label>
                  <select
                    value={newMaxParticipants}
                    onChange={(e) => setNewMaxParticipants(Number(e.target.value))}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white font-bold"
                  >
                    {[4, 8, 16, 32, 64].map((num) => (
                      <option key={num} value={num}>
                        {num} Players
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">Time Control</label>
                  <select
                    value={newTimeControl}
                    onChange={(e) => setNewTimeControl(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white font-bold"
                  >
                    <option value="10+0">10+0 Blitz</option>
                    <option value="15+0">15+0 Rapid</option>
                    <option value="5+0">5+0 Speed</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">Initial Status</label>
                <select
                  value={newInitialStatus}
                  onChange={(e) => setNewInitialStatus(e.target.value as 'DRAFT' | 'REGISTRATION_OPEN')}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white font-bold"
                >
                  <option value="REGISTRATION_OPEN">Open Registration Immediately</option>
                  <option value="DRAFT">Save as Draft</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={isCreating}
                className="w-full py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-black shadow-md transition-colors disabled:opacity-50"
              >
                {isCreating ? 'Creating...' : 'Create Tournament'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
