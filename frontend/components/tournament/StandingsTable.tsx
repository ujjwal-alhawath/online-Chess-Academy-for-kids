'use client';

import React from 'react';
import { Trophy } from 'lucide-react';
import { TournamentStandingRow } from '@/types/tournament.types';

interface StandingsTableProps {
  standings: TournamentStandingRow[];
  currentUserId?: string;
}

export const StandingsTable: React.FC<StandingsTableProps> = ({ standings, currentUserId }) => {
  if (standings.length === 0) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-xs font-bold text-slate-500">
        No participants registered in this tournament yet.
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black uppercase tracking-wider text-slate-500">
              <th className="py-3.5 px-4">Rank</th>
              <th className="py-3.5 px-4">Player</th>
              <th className="py-3.5 px-4 text-center">Matches</th>
              <th className="py-3.5 px-4 text-center">Wins</th>
              <th className="py-3.5 px-4 text-center">Losses</th>
              <th className="py-3.5 px-4 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {standings.map((row) => {
              const isMe = Boolean(currentUserId && row.player?.userId === currentUserId);
              const isChamp = row.status === 'CHAMPION';

              return (
                <tr
                  key={row.studentId}
                  className={`${
                    isChamp
                      ? 'bg-amber-50/70'
                      : isMe
                      ? 'bg-brand-50/50'
                      : 'hover:bg-slate-50/80'
                  } transition-colors`}
                >
                  <td className="py-3.5 px-4 font-black text-slate-900">
                    <span className="inline-flex items-center gap-1.5">
                      {isChamp && <Trophy className="w-4 h-4 text-amber-500" />}
                      <span>#{row.rank}</span>
                    </span>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex items-center space-x-2">
                      <span className="font-extrabold text-slate-900">
                        {row.player?.displayName || 'Academy Student'}
                      </span>
                      {isMe && (
                        <span className="text-[10px] font-black bg-brand-100 text-brand-700 px-2 py-0.5 rounded-full">
                          You
                        </span>
                      )}
                      {row.player && (
                        <span className="text-[11px] font-bold text-slate-400">
                          ({row.player.chessRating})
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-center font-bold text-slate-700">{row.matches}</td>
                  <td className="py-3.5 px-4 text-center font-black text-emerald-700">{row.wins}</td>
                  <td className="py-3.5 px-4 text-center font-bold text-rose-600">{row.losses}</td>
                  <td className="py-3.5 px-4 text-right">
                    <span
                      className={`inline-block text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full border ${
                        row.status === 'CHAMPION'
                          ? 'bg-amber-100 text-amber-800 border-amber-300'
                          : row.status === 'ACTIVE'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : row.status === 'ELIMINATED'
                          ? 'bg-slate-100 text-slate-500 border-slate-200'
                          : 'bg-brand-50 text-brand-700 border-brand-200'
                      }`}
                    >
                      {row.status === 'ELIMINATED' && row.eliminatedInRound
                        ? `Eliminated (R${row.eliminatedInRound})`
                        : row.status}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
