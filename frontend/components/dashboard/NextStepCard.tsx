'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Lock,
  Puzzle,
  Sparkles,
  Target,
} from 'lucide-react';
import { AdaptiveService } from '@/services/adaptive.service';
import {
  AdaptiveLearningPathResponse,
  AdaptiveMasteryResponse,
  AdaptiveNextResponse,
} from '@/types/adaptive.types';

interface NextStepCardProps {
  refreshKey?: number;
}

export const NextStepCard: React.FC<NextStepCardProps> = ({ refreshKey = 0 }) => {
  const [nextData, setNextData] = useState<AdaptiveNextResponse | null>(null);
  const [learningPath, setLearningPath] = useState<AdaptiveLearningPathResponse | null>(null);
  const [mastery, setMastery] = useState<AdaptiveMasteryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    let active = true;

    const loadAdaptive = async () => {
      try {
        setIsLoading(true);
        const [nextRes, pathRes, masteryRes] = await Promise.all([
          AdaptiveService.getNextRecommendation(),
          AdaptiveService.getLearningPath(),
          AdaptiveService.getMastery(),
        ]);
        if (!active) return;
        setNextData(nextRes);
        setLearningPath(pathRes);
        setMastery(masteryRes);
      } catch (err) {
        console.error('Failed to load adaptive recommendation:', err);
      } finally {
        if (active) setIsLoading(false);
      }
    };

    loadAdaptive();
    return () => {
      active = false;
    };
  }, [refreshKey]);

  if (isLoading) {
    return (
      <div className="bg-white rounded-3xl border border-brand-100 p-6 shadow-sm animate-pulse space-y-4">
        <div className="h-6 w-48 bg-slate-200 rounded-lg" />
        <div className="h-20 bg-slate-100 rounded-2xl" />
      </div>
    );
  }

  const rec = nextData?.recommendation;
  if (!rec) return null;

  const evaluatedSkills =
    mastery?.skills.filter((s) => s.evidenceCount > 0).slice(0, 6) || [];

  return (
    <section className="bg-gradient-to-br from-brand-50 via-white to-indigo-50/70 rounded-3xl border border-brand-200/80 p-6 sm:p-7 shadow-sm space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-600 text-white text-xs font-black">
              <Target className="w-3.5 h-3.5" />
              <span>Your Next Step</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-brand-200 text-xs font-extrabold text-brand-700">
              {rec.type === 'LESSON' ? (
                <BookOpen className="w-3.5 h-3.5" />
              ) : (
                <Puzzle className="w-3.5 h-3.5" />
              )}
              <span>{rec.skillName}</span>
            </span>
            <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
              {rec.difficultyLabel}
            </span>
            {rec.isReview && (
              <span className="px-2.5 py-1 rounded-full bg-purple-100 text-purple-800 text-xs font-bold">
                Quick Refresher
              </span>
            )}
          </div>

          <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            {rec.title}
          </h2>
          <p className="text-sm text-slate-600 font-medium leading-relaxed">
            {rec.childFriendlyReason}
          </p>
          {rec.mlSupportHint && (
            <p className="text-xs font-semibold text-brand-700 bg-white/80 border border-brand-200/70 rounded-xl px-3 py-1.5 inline-block">
              {rec.mlSupportHint}
            </p>
          )}

          {/* Kid-friendly skill progress meter */}
          <div className="pt-1 max-w-md space-y-1">
            <div className="flex items-center justify-between text-xs font-bold text-slate-600">
              <span>{rec.skillName} Skill Progress</span>
              <span className="text-brand-700">{rec.masteryScore}%</span>
            </div>
            <div className="w-full h-2.5 bg-white rounded-full border border-slate-200 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-brand-500 to-indigo-500 rounded-full transition-all duration-500"
                style={{ width: `${Math.max(8, rec.masteryScore)}%` }}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2.5 shrink-0">
          <Link
            href={rec.actionHref}
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white text-sm font-black shadow-md shadow-brand-500/20 transition-all"
          >
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>{rec.type === 'LESSON' ? 'Continue Learning' : 'Solve Challenge'}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 transition-colors"
          >
            <Compass className="w-3.5 h-3.5 text-brand-600" />
            <span>{showDetails ? 'Hide Personalized Path' : 'View Personalized Path'}</span>
            {showDetails ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {showDetails && (
        <div className="pt-5 border-t border-brand-200/70 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Personalized Sequence */}
          {learningPath && (
            <div className="space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-600">
                Personalized Path — Focus: {learningPath.focusSkillName}
              </h3>
              <div className="space-y-2">
                {learningPath.steps.map((step) => {
                  const rowContent = (
                    <div
                      className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                        step.status === 'CURRENT'
                          ? 'bg-white border-brand-300 shadow-xs'
                          : step.status === 'COMPLETED'
                            ? 'bg-emerald-50/70 border-emerald-200'
                            : 'bg-white/70 border-slate-200'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-6 h-6 rounded-full bg-slate-900 text-white text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5">
                          {step.stepNumber}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-black text-slate-900 truncate">{step.title}</p>
                          <p className="text-[11px] text-slate-500">{step.reason}</p>
                        </div>
                      </div>
                      <span className="shrink-0 text-[10px] font-extrabold">
                        {step.status === 'COMPLETED' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Done
                          </span>
                        ) : step.status === 'LOCKED_PREREQUISITE' ? (
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <Lock className="w-3 h-3" />
                            Next Up
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-brand-100 text-brand-700">
                            {step.status === 'CURRENT' ? 'Start' : 'Upcoming'}
                          </span>
                        )}
                      </span>
                    </div>
                  );

                  return step.actionHref && step.status !== 'LOCKED_PREREQUISITE' ? (
                    <Link key={step.stepNumber} href={step.actionHref} className="block">
                      {rowContent}
                    </Link>
                  ) : (
                    <div key={step.stepNumber}>{rowContent}</div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Evaluated Skills Snapshot */}
          <div className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-600">
              Your Chess Skills Snapshot
            </h3>
            {evaluatedSkills.length === 0 ? (
              <div className="p-4 rounded-2xl bg-white border border-slate-200 text-xs text-slate-500">
                Solve your first puzzle or lesson above to build your personal chess skill profile!
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {evaluatedSkills.map((sk) => (
                  <div
                    key={sk.skillId}
                    className="p-3 rounded-2xl bg-white border border-slate-200 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs font-black text-slate-800">
                      <span>{sk.name}</span>
                      <span className="text-brand-700">{sk.masteryScore}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          sk.masteryScore >= 70
                            ? 'bg-emerald-500'
                            : sk.masteryScore >= 50
                              ? 'bg-amber-400'
                              : 'bg-rose-400'
                        }`}
                        style={{ width: `${Math.max(8, sk.masteryScore)}%` }}
                      />
                    </div>
                    <p className="text-[10px] font-bold text-slate-400">{sk.statusLabel}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
