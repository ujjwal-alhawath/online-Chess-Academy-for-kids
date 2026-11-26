'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  Crown,
  Trophy,
  Users,
  Calendar,
  Clock,
  ArrowLeft,
  Swords,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Play,
  Maximize2,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { TournamentService } from '@/services/tournament.service';
import { BracketView, StandingsTable } from '@/components/tournament';
import {
  TournamentDTO,
  TournamentParticipantDTO,
  TournamentBracketDTO,
  TournamentMatchDTO,
  TournamentStandingRow,
} from '@/types/tournament.types';

export default function TournamentDetailPage() {
  const params = useParams();
  const router = useRouter();
  const tournamentId = params.tournamentId as string;

  const { user, isLoading: isAuthLoading } = useAuth();

  const [tournament, setTournament] = useState<TournamentDTO | null>(null);
  const [isRegistered, setIsRegistered] = useState(false);
  const [myActiveMatch, setMyActiveMatch] = useState<TournamentMatchDTO | null>(null);
  const [participants, setParticipants] = useState<TournamentParticipantDTO[]>([]);
  const [bracket, setBracket] = useState<TournamentBracketDTO | null>(null);
  const [standings, setStandings] = useState<TournamentStandingRow[]>([]);
  const [activeTab, setActiveTab] = useState<'BRACKET' | 'STANDINGS' | 'PARTICIPANTS'>('BRACKET');

  const [isLoading, setIsLoading] = useState(true);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const canManage = user?.role === 'ADMIN' || user?.role === 'TEACHER';
  const isStudent = user?.role === 'STUDENT';

  const loadAll = useCallback(async () => {
    if (!tournamentId || !user) return;
    try {
      setIsLoading(true);
      setErrorMsg(null);
      const [detailRes, partRes, bracketRes, standRes] = await Promise.all([
        TournamentService.getById(tournamentId),
        TournamentService.getParticipants(tournamentId),
        TournamentService.getBracket(tournamentId),
        TournamentService.getStandings(tournamentId),
      ]);

      if (detailRes.success) {
        setTournament(detailRes.tournament);
        setIsRegistered(detailRes.isRegistered);
        setMyActiveMatch(detailRes.myActiveMatch);
      }
      if (partRes.success) setParticipants(partRes.participants);
      if (bracketRes.success) setBracket(bracketRes.bracket);
      if (standRes.success) setStandings(standRes.standings);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load tournament details');
    } finally {
      setIsLoading(false);
    }
  }, [tournamentId, user]);

  useEffect(() => {
    if (!isAuthLoading && !user) {
      router.push('/login');
    }
  }, [user, isAuthLoading, router]);

  useEffect(() => {
    if (user && tournamentId) {
      loadAll();
    }
  }, [user, tournamentId, loadAll]);

  const handleAction = async (fn: () => Promise<void>, successMessage: string) => {
    if (isActionLoading) return;
    setIsActionLoading(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      await fn();
      setStatusNotice(successMessage);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handlePlayMatch = async (matchId: string) => {
    try {
      setErrorMsg(null);
      const res = await TournamentService.startMatchGame(tournamentId, matchId);
      if (res.success && res.game) {
        router.push(`/play/${res.game._id}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not enter match');
    }
  };

  if (isLoading || isAuthLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-12 h-12 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!tournament) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="bg-white rounded-3xl p-8 max-w-md w-full border border-rose-200 text-center space-y-4">
          <h3 className="font-black text-slate-900 text-lg">Tournament Not Found</h3>
          <p className="text-xs text-slate-600">{errorMsg || 'Unable to locate this tournament.'}</p>
          <Link
            href="/tournaments"
            className="inline-block px-5 py-2.5 rounded-xl bg-brand-600 text-white text-xs font-black"
          >
            Back to Tournaments
          </Link>
        </div>
      </div>
    );
  }

  const isRegistrationOpen = tournament.status === 'REGISTRATION_OPEN';
  const isFull = (tournament.participantCount ?? participants.length) >= tournament.maxParticipants;

  return (
    <div className="min-h-screen bg-slate-50/70 pb-16">
      {/* Header */}
      <header className="bg-white border-b border-slate-200/80 sticky top-0 z-40 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-18 flex items-center justify-between">
          <Link href="/tournaments" className="inline-flex items-center gap-2 text-xs font-extrabold text-slate-600 hover:text-slate-900">
            <ArrowLeft className="w-4 h-4" />
            <span>All Tournaments</span>
          </Link>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={loadAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 border border-slate-200"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
            <Link
              href={`/tournaments/${tournament._id}/bracket`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black text-white bg-slate-900 hover:bg-slate-800"
            >
              <Maximize2 className="w-3.5 h-3.5 text-amber-400" />
              <span>Full Bracket</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 space-y-6">
        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold text-center">
            {errorMsg}
          </div>
        )}
        {statusNotice && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold text-center">
            {statusNotice}
          </div>
        )}

        {/* Champion Celebration Banner */}
        {tournament.status === 'COMPLETED' && tournament.winner && (
          <div className="bg-gradient-to-r from-amber-400 via-amber-300 to-amber-400 rounded-3xl p-6 sm:p-7 text-slate-950 shadow-lg border-2 border-amber-500 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center space-x-4">
              <div className="w-14 h-14 rounded-2xl bg-slate-950 text-amber-400 flex items-center justify-center text-3xl shadow-md">
                🏆
              </div>
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-amber-950/80">
                  Tournament Completed
                </p>
                <h2 className="text-xl sm:text-2xl font-black">
                  🏆 Tournament Champion: {tournament.winner.displayName}
                </h2>
                <p className="text-xs font-bold text-slate-900">
                  Rating: {tournament.winner.chessRating} • +100 Champion Bonus XP Awarded
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Tournament Summary Card */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-xs space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-brand-50 text-brand-700 border border-brand-200">
                  {tournament.status.replace(/_/g, ' ')}
                </span>
                <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  Single Elimination
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-3 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                  <Clock className="w-3 h-3" />
                  <span>{tournament.timeControl}</span>
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                {tournament.name}
              </h1>

              {tournament.description && (
                <p className="text-sm text-slate-600 font-medium leading-relaxed">
                  {tournament.description}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-slate-600 font-bold">
                <span className="flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-brand-600" />
                  <span>
                    {tournament.participantCount ?? participants.length} / {tournament.maxParticipants} Players
                  </span>
                </span>
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-slate-400" />
                  <span>Starts {new Date(tournament.startAt).toLocaleString()}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Server-Authoritative Fair Play</span>
                </span>
              </div>
            </div>

            {/* Action Box: Student Registration & Admin Controls */}
            <div className="flex flex-col gap-3 min-w-[240px]">
              {isStudent && (
                <>
                  {isRegistered ? (
                    <div className="space-y-2">
                      <div className="px-4 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black flex items-center justify-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>You Are Registered</span>
                      </div>
                      {(tournament.status === 'REGISTRATION_OPEN' ||
                        tournament.status === 'REGISTRATION_CLOSED') && (
                        <button
                          type="button"
                          disabled={isActionLoading}
                          onClick={() =>
                            handleAction(
                              () => TournamentService.unregister(tournament._id).then(() => undefined),
                              'Unregistered from tournament'
                            )
                          }
                          className="w-full py-2.5 px-4 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-extrabold transition-colors disabled:opacity-50"
                        >
                          Unregister
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!isRegistrationOpen || isFull || isActionLoading}
                      onClick={() =>
                        handleAction(
                          () => TournamentService.register(tournament._id).then(() => undefined),
                          'Registered for tournament!'
                        )
                      }
                      className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white text-xs font-black shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {!isRegistrationOpen
                        ? 'Registration Closed'
                        : isFull
                        ? 'Tournament Full'
                        : 'Register for Tournament'}
                    </button>
                  )}
                </>
              )}

              {/* Admin / Teacher Lifecycle Controls */}
              {canManage && (
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Organizer Controls
                  </p>
                  {tournament.status === 'DRAFT' && (
                    <button
                      type="button"
                      disabled={isActionLoading}
                      onClick={() =>
                        handleAction(
                          () => TournamentService.openRegistration(tournament._id).then(() => undefined),
                          'Registration is now open!'
                        )
                      }
                      className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black"
                    >
                      Open Registration
                    </button>
                  )}
                  {tournament.status === 'REGISTRATION_OPEN' && (
                    <button
                      type="button"
                      disabled={isActionLoading}
                      onClick={() =>
                        handleAction(
                          () => TournamentService.closeRegistration(tournament._id).then(() => undefined),
                          'Registration closed'
                        )
                      }
                      className="w-full py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black"
                    >
                      Close Registration
                    </button>
                  )}
                  {(tournament.status === 'REGISTRATION_OPEN' ||
                    tournament.status === 'REGISTRATION_CLOSED') && (
                    <button
                      type="button"
                      disabled={isActionLoading}
                      onClick={() =>
                        handleAction(
                          () => TournamentService.start(tournament._id).then(() => undefined),
                          'Tournament started and bracket generated!'
                        )
                      }
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-black"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Start Tournament</span>
                    </button>
                  )}
                  {tournament.status !== 'COMPLETED' && tournament.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      disabled={isActionLoading}
                      onClick={() =>
                        handleAction(
                          () => TournamentService.cancel(tournament._id).then(() => undefined),
                          'Tournament cancelled'
                        )
                      }
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-xs font-bold"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Cancel Tournament</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Rules Summary */}
          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-600">
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/60">
              <p className="font-black text-slate-900">Format & Advancement</p>
              <p className="mt-0.5">Single-elimination knockout. Winners advance automatically; ties use Armageddon Black draw odds.</p>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/60">
              <p className="font-black text-slate-900">Real-Time Clock</p>
              <p className="mt-0.5">Server-authoritative {tournament.timeControl} clock with 30-second disconnect grace period.</p>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/60">
              <p className="font-black text-slate-900">Tournament Rewards</p>
              <p className="mt-0.5">+25 XP per match, +50 XP per win, and +100 Champion Bonus XP.</p>
            </div>
          </div>
        </div>

        {/* Active Match Callout for Student */}
        {myActiveMatch && tournament.status === 'IN_PROGRESS' && (
          <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-brand-600 to-indigo-600 text-white shadow-lg flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center space-x-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center">
                <Swords className="w-6 h-6 text-amber-300" />
              </div>
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                  Your Match • Round {myActiveMatch.round}
                </p>
                <h3 className="font-black text-lg">
                  {myActiveMatch.player1?.displayName || 'Player 1'} vs{' '}
                  {myActiveMatch.player2?.displayName || 'Player 2'}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handlePlayMatch(myActiveMatch._id)}
              className="px-6 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-md transition-all"
            >
              {myActiveMatch.status === 'IN_PROGRESS' ? 'Rejoin Match ⚔️' : 'Play Match ⚔️'}
            </button>
          </div>
        )}

        {/* Section Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          {[
            { id: 'BRACKET' as const, label: 'Bracket', icon: Crown },
            { id: 'STANDINGS' as const, label: 'Standings', icon: Trophy },
            { id: 'PARTICIPANTS' as const, label: `Participants (${participants.length})`, icon: Users },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition-colors ${
                  activeTab === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        {activeTab === 'BRACKET' && bracket && (
          <BracketView bracket={bracket} currentUserId={user.id} onPlayMatch={handlePlayMatch} />
        )}

        {activeTab === 'STANDINGS' && (
          <StandingsTable standings={standings} currentUserId={user.id} />
        )}

        {activeTab === 'PARTICIPANTS' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {participants.length === 0 ? (
              <div className="col-span-full bg-white rounded-3xl border border-slate-200 p-8 text-center text-xs font-bold text-slate-500">
                No students registered yet.
              </div>
            ) : (
              participants.map((p) => (
                <div
                  key={p._id}
                  className="bg-white rounded-2xl p-4 border border-slate-200 flex items-center justify-between"
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-700 font-black text-xs flex items-center justify-center shrink-0">
                      {p.seed ? `#${p.seed}` : '♟️'}
                    </div>
                    <div className="min-w-0">
                      <p className="font-extrabold text-slate-900 text-xs truncate">
                        {p.player?.displayName || 'Academy Student'}
                      </p>
                      <p className="text-[11px] font-bold text-slate-400">
                        Rating: {p.player?.chessRating ?? 500}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                    {p.status}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </main>
    </div>
  );
}
