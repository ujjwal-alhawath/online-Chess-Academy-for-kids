'use client';

import React, { useState } from 'react';
import { Trophy, Swords, CheckCircle2, Clock, Sparkles, ArrowRight } from 'lucide-react';
import { TournamentBracketDTO, TournamentMatchDTO, TournamentPlayerSummary } from '@/types/tournament.types';

interface BracketViewProps {
  bracket: TournamentBracketDTO;
  currentUserId?: string;
  onPlayMatch?: (matchId: string) => Promise<void>;
}

function PlayerSlot({
  player,
  isWinner,
  isCurrentUser,
  isByeOpponent,
}: {
  player: TournamentPlayerSummary | null;
  isWinner: boolean;
  isCurrentUser: boolean;
  isByeOpponent: boolean;
}) {
  if (!player) {
    return (
      <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-400 font-bold">
        <span>{isByeOpponent ? 'BYE (Auto-Advance)' : 'TBD (Winner Pending)'}</span>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-between px-3 py-2 rounded-xl border transition-all ${
        isWinner
          ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-black'
          : isCurrentUser
          ? 'bg-brand-50/70 border-brand-300 text-slate-900 font-extrabold'
          : 'bg-white border-slate-200 text-slate-800 font-bold'
      }`}
    >
      <div className="flex items-center space-x-2 min-w-0">
        <span className="text-xs font-black text-slate-400 shrink-0">
          {isWinner ? '👑' : '♟️'}
        </span>
        <span className="text-xs truncate">
          {player.displayName} {isCurrentUser ? '(You)' : ''}
        </span>
      </div>
      <div className="flex items-center space-x-1.5 shrink-0">
        <span className="text-[10px] font-bold text-slate-400">{player.chessRating}</span>
        {isWinner && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
      </div>
    </div>
  );
}

export const BracketView: React.FC<BracketViewProps> = ({
  bracket,
  currentUserId,
  onPlayMatch,
}) => {
  const [startingMatchId, setStartingMatchId] = useState<string | null>(null);

  if (!bracket.rounds || bracket.rounds.length === 0) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
          <Clock className="w-6 h-6" />
        </div>
        <h3 className="font-black text-slate-900 text-base">Bracket Not Generated Yet</h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          The single-elimination bracket will appear automatically as soon as registration closes and the tournament starts.
        </p>
      </div>
    );
  }

  const handlePlay = async (match: TournamentMatchDTO) => {
    if (!onPlayMatch || startingMatchId) return;
    setStartingMatchId(match._id);
    try {
      await onPlayMatch(match._id);
    } finally {
      setStartingMatchId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="overflow-x-auto pb-4">
        <div className="flex items-stretch gap-6 min-w-max">
          {bracket.rounds.map((roundCol) => (
            <div key={roundCol.round} className="w-72 flex flex-col space-y-4">
              {/* Round Header */}
              <div className="bg-slate-900 text-white rounded-2xl px-4 py-2.5 flex items-center justify-between shadow-xs">
                <span className="font-black text-xs uppercase tracking-wider">{roundCol.label}</span>
                <span className="text-[10px] font-bold text-amber-300">
                  {roundCol.matches.length} {roundCol.matches.length === 1 ? 'Match' : 'Matches'}
                </span>
              </div>

              {/* Matches Stack */}
              <div className="flex-1 flex flex-col justify-around gap-4">
                {roundCol.matches.map((match) => {
                  const isP1 = Boolean(currentUserId && match.player1?.userId === currentUserId);
                  const isP2 = Boolean(currentUserId && match.player2?.userId === currentUserId);
                  const isParticipant = isP1 || isP2;
                  const canPlay =
                    isParticipant &&
                    bracket.status === 'IN_PROGRESS' &&
                    (match.status === 'READY' || match.status === 'IN_PROGRESS');

                  const p1Won = Boolean(match.winner && match.player1 && match.winner.studentId === match.player1.studentId);
                  const p2Won = Boolean(match.winner && match.player2 && match.winner.studentId === match.player2.studentId);

                  return (
                    <div
                      key={match._id}
                      className={`rounded-2xl p-3.5 border-2 space-y-2.5 bg-white shadow-xs transition-all ${
                        canPlay
                          ? 'border-brand-500 ring-2 ring-brand-500/20'
                          : match.status === 'IN_PROGRESS'
                          ? 'border-amber-300'
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider">
                        <span className="text-slate-400">Match #{match.matchNumber}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full border ${
                            match.status === 'COMPLETED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : match.status === 'BYE'
                              ? 'bg-slate-100 text-slate-600 border-slate-200'
                              : match.status === 'IN_PROGRESS'
                              ? 'bg-amber-50 text-amber-700 border-amber-300 animate-pulse'
                              : match.status === 'READY'
                              ? 'bg-brand-50 text-brand-700 border-brand-200'
                              : 'bg-slate-50 text-slate-400 border-slate-200'
                          }`}
                        >
                          {match.status === 'IN_PROGRESS'
                            ? 'Live Match'
                            : match.status === 'READY'
                            ? 'Ready'
                            : match.status}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <PlayerSlot
                          player={match.player1}
                          isWinner={p1Won}
                          isCurrentUser={isP1}
                          isByeOpponent={false}
                        />
                        <PlayerSlot
                          player={match.player2}
                          isWinner={p2Won}
                          isCurrentUser={isP2}
                          isByeOpponent={match.status === 'BYE'}
                        />
                      </div>

                      {canPlay && onPlayMatch && (
                        <button
                          type="button"
                          disabled={startingMatchId === match._id}
                          onClick={() => handlePlay(match)}
                          className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white text-xs font-black shadow-sm transition-all disabled:opacity-50"
                        >
                          <Swords className="w-3.5 h-3.5" />
                          <span>
                            {startingMatchId === match._id
                              ? 'Entering Arena...'
                              : match.status === 'IN_PROGRESS'
                              ? 'Rejoin Active Match'
                              : 'Play Match'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Champion Column */}
          <div className="w-64 flex flex-col space-y-4">
            <div className="bg-gradient-to-r from-amber-500 to-amber-400 text-slate-950 rounded-2xl px-4 py-2.5 flex items-center justify-between shadow-xs">
              <span className="font-black text-xs uppercase tracking-wider">Champion</span>
              <Trophy className="w-4 h-4" />
            </div>
            <div className="flex-1 flex items-center">
              <div
                className={`w-full rounded-3xl p-5 border-2 text-center space-y-3 ${
                  bracket.winner
                    ? 'bg-gradient-to-b from-amber-50 to-white border-amber-400 shadow-md'
                    : 'bg-slate-50 border-dashed border-slate-200'
                }`}
              >
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto text-2xl ${
                    bracket.winner
                      ? 'bg-amber-400 text-slate-950 shadow-md shadow-amber-400/30'
                      : 'bg-slate-200 text-slate-400'
                  }`}
                >
                  🏆
                </div>
                {bracket.winner ? (
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-amber-700 bg-amber-100 px-2.5 py-0.5 rounded-full">
                      <Sparkles className="w-3 h-3" />
                      <span>Tournament Champion</span>
                    </span>
                    <p className="font-black text-slate-900 text-base">{bracket.winner.displayName}</p>
                    <p className="text-xs font-bold text-slate-500">
                      Rating: {bracket.winner.chessRating}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="font-black text-slate-500 text-xs uppercase">Awaiting Final</p>
                    <p className="text-[11px] text-slate-400">
                      Champion will be crowned when the final match completes.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
