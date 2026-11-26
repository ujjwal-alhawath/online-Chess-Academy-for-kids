'use client';

import React from 'react';
import { Clock } from 'lucide-react';

interface ChessClockProps {
  timeMs: number;
  isActive: boolean;
  playerName: string;
  playerColor: 'white' | 'black';
  isCurrentUser?: boolean;
  className?: string;
}

export const ChessClock: React.FC<ChessClockProps> = ({
  timeMs,
  isActive,
  playerName,
  playerColor,
  isCurrentUser = false,
  className = '',
}) => {
  const totalSeconds = Math.max(0, Math.floor(timeMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const isLowTime = totalSeconds <= 30;

  const formattedTime = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

  return (
    <div
      className={`p-3 sm:p-3.5 rounded-2xl border-2 transition-all flex items-center justify-between gap-3 ${
        isActive
          ? isLowTime
            ? 'bg-rose-50 border-rose-500 shadow-md shadow-rose-500/20 ring-2 ring-rose-400/30'
            : 'bg-amber-50/90 border-amber-400 shadow-md shadow-amber-400/20 ring-2 ring-amber-400/30'
          : 'bg-white border-slate-200 text-slate-700'
      } ${className}`}
    >
      <div className="flex items-center space-x-2.5 min-w-0">
        <div
          className={`w-7 h-7 rounded-xl flex items-center justify-center font-black text-sm shrink-0 ${
            playerColor === 'white'
              ? 'bg-slate-100 text-slate-800 border border-slate-300'
              : 'bg-slate-900 text-white'
          }`}
        >
          {playerColor === 'white' ? '♔' : '♚'}
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 truncate">
            {playerColor === 'white' ? 'White' : 'Black'} {isCurrentUser ? '(You)' : ''}
          </p>
          <p className="font-extrabold text-xs text-slate-900 truncate">{playerName}</p>
        </div>
      </div>

      <div className="flex items-center space-x-1.5 shrink-0">
        <Clock
          className={`w-4 h-4 ${
            isActive
              ? isLowTime
                ? 'text-rose-600 animate-pulse'
                : 'text-amber-600'
              : 'text-slate-400'
          }`}
        />
        <span
          className={`font-mono font-black text-base sm:text-lg tracking-tight tabular-nums ${
            isActive
              ? isLowTime
                ? 'text-rose-700 font-extrabold'
                : 'text-amber-900'
              : 'text-slate-800'
          }`}
        >
          {formattedTime}
        </span>
      </div>
    </div>
  );
};
