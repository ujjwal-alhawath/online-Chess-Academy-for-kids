'use client';

import React from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Gamepad2,
  History,
  Medal,
  Swords,
} from 'lucide-react';
import { NormalizedActivityItem, NormalizedActivityType } from '@/types/teacher.types';
import { EmptyState } from './EmptyState';

interface ActivityFeedProps {
  activities: NormalizedActivityItem[];
  title?: string;
  subtitle?: string;
  emptyDescription?: string;
  className?: string;
}

function getActivityMeta(type: NormalizedActivityType) {
  switch (type) {
    case 'LESSON_COMPLETED':
      return {
        icon: BookOpen,
        badge: 'Lesson',
        styles: 'bg-brand-50 text-brand-600 border-brand-100',
        pill: 'bg-brand-100 text-brand-700',
      };
    case 'PUZZLE_SOLVED':
      return {
        icon: CheckCircle2,
        badge: 'Puzzle',
        styles: 'bg-emerald-50 text-emerald-600 border-emerald-100',
        pill: 'bg-emerald-100 text-emerald-700',
      };
    case 'GAME_COMPLETED':
      return {
        icon: Gamepad2,
        badge: 'Chess Game',
        styles: 'bg-indigo-50 text-indigo-600 border-indigo-100',
        pill: 'bg-indigo-100 text-indigo-700',
      };
    case 'TOURNAMENT_COMPLETED':
    case 'TOURNAMENT_JOINED':
      return {
        icon: Swords,
        badge: 'Tournament',
        styles: 'bg-amber-50 text-amber-600 border-amber-100',
        pill: 'bg-amber-100 text-amber-800',
      };
    case 'BADGE_EARNED':
      return {
        icon: Award,
        badge: 'Badge',
        styles: 'bg-purple-50 text-purple-600 border-purple-100',
        pill: 'bg-purple-100 text-purple-700',
      };
    default:
      return {
        icon: Medal,
        badge: 'Activity',
        styles: 'bg-slate-50 text-slate-600 border-slate-100',
        pill: 'bg-slate-100 text-slate-700',
      };
  }
}

export const ActivityFeed: React.FC<ActivityFeedProps> = ({
  activities,
  title = 'Recent Learning Activity',
  subtitle = 'Chronological feed of lessons, puzzles, games, and milestones',
  emptyDescription = 'Completed lessons, solved puzzles, games, and badges will appear here.',
  className = '',
}) => {
  if (!activities || activities.length === 0) {
    return (
      <div className={`bg-white rounded-3xl border border-slate-200 p-6 shadow-sm ${className}`}>
        <h3 className="font-black text-slate-900 text-lg mb-4 flex items-center gap-2">
          <History className="w-5 h-5 text-brand-600" />
          <span>{title}</span>
        </h3>
        <EmptyState icon={History} title="No Activity Yet" description={emptyDescription} />
      </div>
    );
  }

  return (
    <div className={`bg-white rounded-3xl border border-slate-200 p-6 shadow-sm ${className}`}>
      <div className="flex items-center justify-between pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-brand-50 text-brand-600 border border-brand-100">
            <History className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-black text-slate-900 text-base sm:text-lg">{title}</h3>
            <p className="text-xs text-slate-500 font-medium">{subtitle}</p>
          </div>
        </div>
        <span className="text-xs font-bold text-slate-500 bg-slate-100 px-3 py-1 rounded-full">
          {activities.length} events
        </span>
      </div>

      <div className="divide-y divide-slate-100 pt-2">
        {activities.map((item) => {
          const meta = getActivityMeta(item.type);
          const Icon = meta.icon;
          const formattedDate = new Date(item.timestamp).toLocaleString(undefined, {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          });

          return (
            <div key={item.id} className="py-3.5 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className={`p-2 rounded-xl border shrink-0 mt-0.5 ${meta.styles}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-0.5">
                    <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${meta.pill}`}>
                      {meta.badge}
                    </span>
                    <span className="text-xs font-bold text-slate-800 truncate">{item.title}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.summary}</p>
                </div>
              </div>
              <span className="text-[11px] font-semibold text-slate-400 shrink-0 whitespace-nowrap">
                {formattedDate}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
