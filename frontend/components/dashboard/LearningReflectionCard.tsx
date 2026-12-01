'use client';

import React, { useState } from 'react';
import { CheckCircle2, HeartHandshake, Sparkles } from 'lucide-react';
import { EngagementService } from '@/services/engagement.service';
import { StudentFeelingChoice } from '@/types/adaptive.types';

interface LearningReflectionCardProps {
  activityType?: 'GAME' | 'LESSON' | 'PUZZLE' | 'GENERAL';
  gameId?: string | null;
  lessonId?: string | null;
  puzzleId?: string | null;
  onSubmitted?: () => void;
  className?: string;
}

const FEELING_OPTIONS: Array<{
  mood: StudentFeelingChoice;
  emoji: string;
  label: string;
  accent: string;
}> = [
  {
    mood: 'CONFIDENT',
    emoji: '😊',
    label: 'Confident',
    accent: 'hover:border-emerald-300 hover:bg-emerald-50',
  },
  {
    mood: 'GOOD',
    emoji: '🙂',
    label: 'Good',
    accent: 'hover:border-brand-300 hover:bg-brand-50',
  },
  {
    mood: 'OKAY',
    emoji: '😐',
    label: 'Okay',
    accent: 'hover:border-slate-300 hover:bg-slate-100',
  },
  {
    mood: 'DIFFICULT',
    emoji: '😟',
    label: 'Difficult',
    accent: 'hover:border-amber-300 hover:bg-amber-50',
  },
  {
    mood: 'FRUSTRATED',
    emoji: '😣',
    label: 'Frustrated',
    accent: 'hover:border-rose-300 hover:bg-rose-50',
  },
];

export const LearningReflectionCard: React.FC<LearningReflectionCardProps> = ({
  activityType = 'GENERAL',
  gameId = null,
  lessonId = null,
  puzzleId = null,
  onSubmitted,
  className = '',
}) => {
  const [selectedMood, setSelectedMood] = useState<StudentFeelingChoice | null>(null);
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);
  const [personalizedTip, setPersonalizedTip] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (mood: StudentFeelingChoice) => {
    setSelectedMood(mood);
    setError(null);

    try {
      setIsSubmitting(true);
      const res = await EngagementService.submitReflection({
        mood,
        activityType,
        gameId,
        lessonId,
        puzzleId,
        nextGoal: note.trim() || undefined,
      });
      setSubmittedMsg(
        res.message || "Thanks for telling us. We'll use this to personalize your next activity."
      );
      setPersonalizedTip(res.engagement?.childFriendlyMessage || null);
      if (onSubmitted) onSubmitted();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Could not save reflection right now.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section
      className={`bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-100">
            <HeartHandshake className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-black text-slate-900 text-base">
              Quick Check-In: How are you feeling about practice?
            </h3>
            <p className="text-xs text-slate-500 font-medium">
              Completely optional — helps Chess Hero pick the right challenge for you!
            </p>
          </div>
        </div>
        <span className="text-[11px] font-bold text-slate-400 self-start sm:self-auto">
          Optional
        </span>
      </div>

      {submittedMsg ? (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-black text-emerald-950">{submittedMsg}</p>
              {personalizedTip && (
                <p className="text-xs text-emerald-800 mt-0.5 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>{personalizedTip}</span>
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSubmittedMsg(null);
              setSelectedMood(null);
              setNote('');
            }}
            className="text-xs font-extrabold text-emerald-700 hover:underline self-end sm:self-auto shrink-0"
          >
            Update Check-In
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {FEELING_OPTIONS.map((opt) => (
              <button
                key={opt.mood}
                type="button"
                disabled={isSubmitting}
                onClick={() => handleSubmit(opt.mood)}
                className={`flex items-center justify-center gap-2 px-3 py-3 rounded-2xl border text-xs font-extrabold transition-all active:scale-95 disabled:opacity-50 ${
                  selectedMood === opt.mood
                    ? 'border-brand-500 bg-brand-50 text-brand-800 shadow-xs'
                    : `border-slate-200 bg-slate-50/70 text-slate-700 ${opt.accent}`
                }`}
              >
                <span className="text-lg" aria-hidden="true">
                  {opt.emoji}
                </span>
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder="Optional note before picking an icon (e.g. 'Knights were tricky!')"
            className="w-full px-4 py-2 rounded-xl border border-slate-200 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
          />

          {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
        </div>
      )}
    </section>
  );
};
