'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Crown,
  Bot,
  Users,
  Sparkles,
  Zap,
  ArrowRight,
  History,
  LayoutDashboard,
  Globe,
  Loader2,
  Clock,
  Swords,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { GameService } from '@/services/game.service';
import { useMatchmaking } from '@/hooks/useMatchmaking';
import { AiDifficulty } from '@/types/chess.types';
import { StudentProfileData } from '@/services/auth.service';

export default function PlaySetupPage() {
  const router = useRouter();
  const { user, profile, isLoading: isAuthLoading } = useAuth();

  const [gameMode, setGameMode] = useState<'MULTIPLAYER' | 'AI' | 'PRACTICE'>('MULTIPLAYER');
  const [aiDifficulty, setAiDifficulty] = useState<AiDifficulty>('EASY' as unknown as AiDifficulty);
  const [playerColor, setPlayerColor] = useState<'white' | 'black' | 'random'>('white');
  const [isStarting, setIsStarting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const studentRating = (profile as StudentProfileData)?.chessRating || 500;

  const {
    status: mmStatus,
    searchSeconds,
    matchedData,
    errorMessage: mmError,
    ratingRange,
    startMatchmaking,
    cancelMatchmaking,
  } = useMatchmaking(studentRating);

  // Authentication Guard
  useEffect(() => {
    if (!isAuthLoading && !user) {
      router.push('/login');
    }
  }, [user, isAuthLoading, router]);

  const handleStartGame = async () => {
    if (isStarting) return;
    setIsStarting(true);
    setErrorMsg(null);

    try {
      const res = await GameService.createGame({
        gameMode,
        aiLevel: gameMode === 'AI' ? (aiDifficulty as unknown as AiDifficulty) : undefined,
        playerColor,
      });

      if (res.success && res.game) {
        router.push(`/play/${res.game._id}`);
      } else {
        setErrorMsg('Could not initialize game on academy server.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create game');
    } finally {
      setIsStarting(false);
    }
  };

  if (isAuthLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-12 h-12 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const formatTimer = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const s = secs % 60;
    return `${mins}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen bg-slate-50/70 pb-16">
      {/* Top Navbar */}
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
                Play & Practice Arena
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            <Link
              href="/games"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition-colors"
            >
              <History className="w-3.5 h-3.5" />
              <span>Match History</span>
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

      {/* Main Container */}
      <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-10 space-y-8">
        {/* Title banner */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-brand-50 border border-brand-200/60 text-brand-700 text-xs font-black uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5 text-brand-600" />
            <span>Tactical Practice Arena</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
            Start a Chess Match
          </h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto font-medium">
            Challenge fellow academy students in real time or sharpen your skills against the academy robot.
          </p>
        </div>

        {(errorMsg || mmError) && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold text-center">
            {errorMsg || mmError}
          </div>
        )}

        {/* Setup Card */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-7">
          {/* 1. Opponent Selection */}
          <div className="space-y-3">
            <label className="text-xs font-black uppercase tracking-wider text-slate-500">
              1. Choose Game Mode
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Multiplayer */}
              <button
                type="button"
                onClick={() => setGameMode('MULTIPLAYER')}
                className={`p-4 rounded-2xl border-2 text-left transition-all flex flex-col justify-between space-y-2 relative overflow-hidden ${
                  gameMode === 'MULTIPLAYER'
                    ? 'border-brand-500 bg-brand-50/60 ring-2 ring-brand-500/20'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <div className="p-2.5 rounded-xl bg-brand-600 text-white shrink-0 shadow-sm">
                    <Globe className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-300">
                    Live
                  </span>
                </div>
                <div>
                  <h4 className="font-black text-slate-900 text-sm">Play Online</h4>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Match with students of similar rating in real time.
                  </p>
                </div>
              </button>

              {/* AI Robot */}
              <button
                type="button"
                onClick={() => setGameMode('AI')}
                className={`p-4 rounded-2xl border-2 text-left transition-all flex flex-col justify-between space-y-2 ${
                  gameMode === 'AI'
                    ? 'border-indigo-500 bg-indigo-50/50 ring-2 ring-indigo-500/20'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="p-2.5 rounded-xl bg-indigo-100 text-indigo-700 shrink-0 w-fit">
                  <Bot className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-black text-slate-900 text-sm">Play vs Robot</h4>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Adjustable Stockfish AI for personalized training.
                  </p>
                </div>
              </button>

              {/* Practice / Sandbox */}
              <button
                type="button"
                onClick={() => setGameMode('PRACTICE')}
                className={`p-4 rounded-2xl border-2 text-left transition-all flex flex-col justify-between space-y-2 ${
                  gameMode === 'PRACTICE'
                    ? 'border-slate-500 bg-slate-50 ring-2 ring-slate-400/20'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="p-2.5 rounded-2xl bg-slate-100 text-slate-700 shrink-0 w-fit">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-black text-slate-900 text-sm">Pass & Play</h4>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Practice opening theories and experiment freely.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* MULTIPLAYER SECTION */}
          {gameMode === 'MULTIPLAYER' && (
            <div className="space-y-5 pt-2 border-t border-slate-100">
              {/* Matchmaking Info Card */}
              <div className="bg-slate-50 rounded-2xl p-4 sm:p-5 border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Swords className="w-4 h-4 text-brand-600" />
                    <span className="font-black text-xs uppercase tracking-wider text-slate-700">
                      Multiplayer Matchmaking Settings
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-100 px-2.5 py-0.5 rounded-full border border-amber-300">
                    <Clock className="w-3 h-3" />
                    <span>10 Min Blitz</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="bg-white p-3 rounded-xl border border-slate-200 text-center">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Your Chess Rating</p>
                    <p className="font-black text-lg text-slate-900">{studentRating}</p>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-slate-200 text-center">
                    <p className="text-[10px] font-bold uppercase text-slate-400">Match Range (+/- 200)</p>
                    <p className="font-black text-lg text-brand-600">
                      {ratingRange.min} – {ratingRange.max}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-200/60">
                  <span className="flex items-center gap-1 font-bold text-slate-600">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Server-Authoritative Clock & Move Validation</span>
                  </span>
                  <span className="font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 text-[11px]">
                    +25 XP Complete / +50 XP Win
                  </span>
                </div>
              </div>

              {/* Matchmaking Queue Active States */}
              {mmStatus === 'SEARCHING' && (
                <div className="p-6 rounded-2xl bg-brand-50/70 border-2 border-brand-400 text-center space-y-4 animate-in fade-in">
                  <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
                    <div className="absolute inset-0 rounded-full border-4 border-brand-400/30 animate-ping" />
                    <div className="w-12 h-12 rounded-full bg-brand-600 text-white flex items-center justify-center shadow-md">
                      <Loader2 className="w-6 h-6 animate-spin" />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <h4 className="font-black text-slate-900 text-base">
                      Searching for an Academy Opponent...
                    </h4>
                    <p className="text-xs text-slate-600 font-medium">
                      Finding a match within rating range {ratingRange.min} – {ratingRange.max}
                    </p>
                    <p className="text-sm font-mono font-black text-brand-700 pt-1">
                      Time Elapsed: {formatTimer(searchSeconds)}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={cancelMatchmaking}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-rose-600 text-xs font-extrabold border border-rose-200 shadow-xs transition-colors"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Cancel Matchmaking</span>
                  </button>
                </div>
              )}

              {mmStatus === 'MATCHED' && matchedData && (
                <div className="p-6 rounded-2xl bg-emerald-50 border-2 border-emerald-400 text-center space-y-3 animate-in zoom-in-95">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center mx-auto shadow-md">
                    <Crown className="w-6 h-6 fill-current text-amber-300" />
                  </div>
                  <h4 className="font-black text-slate-900 text-lg">Match Found! ⚔️</h4>
                  <p className="text-xs text-slate-600 font-medium">
                    Opponent: <span className="font-extrabold text-slate-900">{matchedData.opponent.username}</span> (Rating: {matchedData.opponent.rating})
                  </p>
                  <p className="text-xs font-bold text-emerald-700">
                    You play as <span className="uppercase font-black">{matchedData.playerColor}</span>. Entering arena...
                  </p>
                </div>
              )}

              {(mmStatus === 'IDLE' || mmStatus === 'ERROR') && (
                <button
                  type="button"
                  onClick={startMatchmaking}
                  className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white font-black text-sm py-4 px-6 rounded-2xl shadow-lg shadow-brand-500/25 hover:scale-[1.01] active:scale-[0.99] transition-all"
                >
                  <Globe className="w-4 h-4" />
                  <span>Find Online Opponent (10 Min Match)</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {/* AI DIFFICULTY (if AI mode) */}
          {gameMode === 'AI' && (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <label className="text-xs font-black uppercase tracking-wider text-slate-500">
                2. Choose Robot Difficulty
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    id: 'BEGINNER' as AiDifficulty,
                    title: 'Beginner',
                    emoji: '🌱',
                    desc: 'Friendly moves, forgiving plays',
                  },
                  {
                    id: 'MEDIUM' as AiDifficulty,
                    title: 'Thinking Player',
                    emoji: '🧠',
                    desc: 'Solid fundamentals & tactics',
                  },
                  {
                    id: 'HARD' as AiDifficulty,
                    title: 'Chess Master',
                    emoji: '👑',
                    desc: 'Sharp tactical master calculation',
                  },
                ].map((diff) => (
                  <button
                    key={diff.id}
                    type="button"
                    onClick={() => setAiDifficulty(diff.id)}
                    className={`p-3.5 rounded-2xl border-2 text-center transition-all space-y-1.5 ${
                      aiDifficulty === diff.id
                        ? 'border-amber-400 bg-amber-50/80 ring-2 ring-amber-400/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className="text-2xl block">{diff.emoji}</span>
                    <h5 className="font-black text-slate-900 text-xs sm:text-sm">{diff.title}</h5>
                    <p className="text-[11px] text-slate-500 font-medium">{diff.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* CHOOSE COLOR (for AI & Practice) */}
          {gameMode !== 'MULTIPLAYER' && (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <label className="text-xs font-black uppercase tracking-wider text-slate-500">
                {gameMode === 'AI' ? '3.' : '2.'} Choose Your Army Color
              </label>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { id: 'white' as const, label: 'White Army', symbol: '♔', desc: 'Moves first' },
                  { id: 'black' as const, label: 'Black Army', symbol: '♚', desc: 'Counter-strikes' },
                  { id: 'random' as const, label: 'Surprise Me', symbol: '🎲', desc: 'Random choice' },
                ].map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setPlayerColor(c.id)}
                    className={`p-3.5 rounded-2xl border-2 text-center transition-all space-y-1 ${
                      playerColor === c.id
                        ? 'border-brand-500 bg-brand-50/60 ring-2 ring-brand-500/20'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className="text-2xl font-black block">{c.symbol}</span>
                    <p className="font-black text-slate-900 text-xs">{c.label}</p>
                    <p className="text-[10px] text-slate-500 font-medium">{c.desc}</p>
                  </button>
                ))}
              </div>

              {/* Launch Button for AI & Practice */}
              <div className="pt-3">
                <button
                  type="button"
                  disabled={isStarting}
                  onClick={handleStartGame}
                  className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-amber-400 via-amber-500 to-amber-400 text-slate-950 font-black text-sm py-4 px-6 rounded-2xl shadow-lg shadow-amber-500/25 hover:scale-[1.01] active:scale-[0.99] transition-all disabled:opacity-50"
                >
                  <span>{isStarting ? 'Preparing Chessboard...' : 'Enter Arena & Start Game'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
