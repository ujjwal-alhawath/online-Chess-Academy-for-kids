'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Trophy, RefreshCw } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { TournamentService } from '@/services/tournament.service';
import { BracketView } from '@/components/tournament';
import { TournamentBracketDTO } from '@/types/tournament.types';

export default function TournamentBracketPage() {
  const params = useParams();
  const router = useRouter();
  const tournamentId = params.tournamentId as string;
  const { user, isLoading: isAuthLoading } = useAuth();

  const [bracket, setBracket] = useState<TournamentBracketDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadBracket = useCallback(async () => {
    if (!tournamentId || !user) return;
    try {
      setIsLoading(true);
      setErrorMsg(null);
      const res = await TournamentService.getBracket(tournamentId);
      if (res.success) {
        setBracket(res.bracket);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load tournament bracket');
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
      loadBracket();
    }
  }, [user, tournamentId, loadBracket]);

  const handlePlayMatch = async (matchId: string) => {
    try {
      const res = await TournamentService.startMatchGame(tournamentId, matchId);
      if (res.success && res.game) {
        router.push(`/play/${res.game._id}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start match');
    }
  };

  if (isLoading || isAuthLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-12 h-12 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/70 pb-16">
      <header className="bg-white border-b border-slate-200/80 sticky top-0 z-40 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-18 flex items-center justify-between">
          <Link
            href={`/tournaments/${tournamentId}`}
            className="inline-flex items-center gap-2 text-xs font-extrabold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Tournament Details</span>
          </Link>

          <button
            type="button"
            onClick={loadBracket}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Bracket</span>
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1 rounded-full">
              <Trophy className="w-3.5 h-3.5" />
              <span>Single-Elimination Bracket</span>
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 mt-2">
              {bracket?.name || 'Tournament Bracket'}
            </h1>
          </div>
        </div>

        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold text-center">
            {errorMsg}
          </div>
        )}

        {bracket && (
          <BracketView bracket={bracket} currentUserId={user.id} onPlayMatch={handlePlayMatch} />
        )}
      </main>
    </div>
  );
}
