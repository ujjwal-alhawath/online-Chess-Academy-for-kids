'use client';

import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Crown,
  Flame,
  Gamepad2,
  Puzzle,
  Swords,
  Target,
  Trophy,
  TrendingUp,
} from 'lucide-react';
import { SafeStudentDetailResponse } from '@/types/teacher.types';
import { StatCard } from './StatCard';
import { XPProgress } from './XPProgress';
import { StreakCard } from './StreakCard';
import { BadgeShowcase } from './BadgeShowcase';
import { ActivityFeed } from './ActivityFeed';

interface StudentDetailPanelProps {
  data: Omit<SafeStudentDetailResponse, 'success'>;
  roleLabel?: string;
}

type DetailTab = 'OVERVIEW' | 'LEARNING' | 'CHESS' | 'BADGES';

export const StudentDetailPanel: React.FC<StudentDetailPanelProps> = ({
  data,
  roleLabel = 'Academy Student',
}) => {
  const [activeTab, setActiveTab] = useState<DetailTab>('OVERVIEW');
  const {
    student,
    learning,
    puzzles,
    chess,
    badges,
    recentActivity,
    enrolledClasses,
    assignments,
    adaptive,
  } = data;

  return (
    <div className="space-y-6">
      {/* Student Profile Summary Banner */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-brand-500 to-indigo-600 text-white text-3xl flex items-center justify-center shadow-md shrink-0">
            {student.avatar || '♟️'}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-black text-slate-900">{student.displayName}</h2>
              <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-100">
                {roleLabel}
              </span>
              {student.username && (
                <span className="text-xs font-semibold text-slate-400">@{student.username}</span>
              )}
            </div>
            <p className="text-xs text-slate-500 font-medium mt-1">
              Chess Rating <span className="font-black text-slate-800">{student.rating}</span> •
              Level <span className="font-black text-slate-800">{student.level}</span> •{' '}
              {student.xp.toLocaleString()} XP
            </p>
            {enrolledClasses && enrolledClasses.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {enrolledClasses.map((c) => (
                  <span
                    key={c.id}
                    className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700"
                  >
                    {c.name} ({c.gradeLevel})
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {(['OVERVIEW', 'LEARNING', 'CHESS', 'BADGES'] as DetailTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-colors ${
                activeTab === tab
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab === 'OVERVIEW'
                ? 'Overview'
                : tab === 'LEARNING'
                  ? 'Lessons & Puzzles'
                  : tab === 'CHESS'
                    ? 'Games & Tournaments'
                    : 'Badges'}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Chess Rating"
          value={student.rating}
          subtitle={`${student.stats.gamesPlayed} games (${student.stats.winRate}% win rate)`}
          icon={Crown}
          color="brand"
        />
        <StatCard
          title="Lessons Completed"
          value={`${student.stats.lessonsCompleted}/${student.stats.totalPublishedLessons}`}
          subtitle={`${student.stats.lessonProgressPercentage}% curriculum progress`}
          icon={BookOpen}
          color="purple"
        />
        <StatCard
          title="Tactical Puzzles"
          value={student.stats.puzzlesSolved}
          subtitle={`${student.stats.puzzleAccuracy}% solve accuracy (${student.stats.puzzleAttempts} tries)`}
          icon={Puzzle}
          color="emerald"
        />
        <StatCard
          title="Practice Streak"
          value={`${student.streak.current}d`}
          subtitle={`Longest record: ${student.streak.longest} days`}
          icon={Flame}
          color="amber"
        />
      </div>

      {activeTab === 'OVERVIEW' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <XPProgress xpProgress={student.xpProgress} />
            </div>
            <StreakCard streak={student.streak} />
          </div>

          {adaptive && roleLabel === 'Linked Child' && (
            <div className="bg-gradient-to-br from-indigo-50/70 via-white to-emerald-50/50 rounded-3xl border border-indigo-100 p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-100 text-indigo-700">
                  <Target className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-lg">Learning Focus Summary</h3>
                  <p className="text-xs text-slate-500 font-medium">
                    Safe educational overview based on recent practice
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
                  <span className="text-[10px] font-black uppercase text-slate-400">
                    Current Focus
                  </span>
                  <p className="text-sm font-black text-slate-900">
                    {adaptive.parentSummary.currentLearningFocus}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-emerald-200 p-4 space-y-1">
                  <span className="text-[10px] font-black uppercase text-emerald-600">
                    Strength
                  </span>
                  <p className="text-sm font-black text-slate-900">
                    {adaptive.parentSummary.strengthLabel}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-amber-200 p-4 space-y-1">
                  <span className="text-[10px] font-black uppercase text-amber-700">
                    Learning Signal
                  </span>
                  <p className="text-sm font-black text-slate-900">
                    {adaptive.parentSummary.learningSignalLabel || adaptive.parentSummary.needsPracticeLabel}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-brand-200 p-4 space-y-1">
                  <span className="text-[10px] font-black uppercase text-brand-700">
                    Recommended Support
                  </span>
                  <p className="text-sm font-black text-slate-900">
                    {adaptive.parentSummary.recommendedSupport || adaptive.parentSummary.nextGoal}
                  </p>
                </div>
              </div>
              {adaptive.parentSummary.learningRiskSupport && (
                <div className="mt-4 bg-white rounded-2xl border border-slate-200 p-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-brand-700">
                      Current Learning Support
                    </span>
                    <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-800 border border-brand-100">
                      {adaptive.parentSummary.learningRiskSupport.supportLevelLabel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700">
                    {adaptive.parentSummary.learningRiskSupport.summary}
                  </p>
                  <p className="text-xs font-bold text-slate-800">
                    Suggested support: {adaptive.parentSummary.learningRiskSupport.suggestedSupportAction}
                  </p>
                </div>
              )}
            </div>
          )}

          {adaptive && roleLabel !== 'Linked Child' && (
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-brand-50 text-brand-600">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-slate-900 text-lg">
                      Adaptive Skill Mastery &amp; Diagnostics
                    </h3>
                    <p className="text-xs text-slate-500 font-medium">
                      Deterministic skill strengths, detected gaps, and next recommended practice
                    </p>
                  </div>
                </div>
                {adaptive.recommendedNext && (
                  <div className="px-3.5 py-2 rounded-2xl bg-brand-50 border border-brand-100 text-xs">
                    <span className="font-bold text-brand-700">Recommended Next: </span>
                    <span className="font-black text-slate-900">
                      {adaptive.recommendedNext.title} ({adaptive.recommendedNext.skillName})
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="space-y-3">
                  <h4 className="text-xs font-black uppercase tracking-wider text-emerald-700">
                    Strongest Skills &amp; Recent Gains
                  </h4>
                  {adaptive.strongestSkills.length === 0 ? (
                    <p className="text-xs text-slate-500 p-4 rounded-2xl bg-slate-50">
                      No evaluated skill mastery yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {adaptive.strongestSkills.map((sk) => (
                        <div
                          key={sk.skillId}
                          className="p-3.5 rounded-2xl bg-emerald-50/50 border border-emerald-200/80 flex items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-sm font-black text-slate-900">{sk.skillName}</p>
                            <p className="text-[11px] text-slate-500">
                              {sk.statusLabel} • Confidence {Math.round(sk.confidence * 100)}%
                            </p>
                          </div>
                          <span className="text-sm font-black text-emerald-700">
                            {sk.masteryScore}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {adaptive.recentImprovements.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {adaptive.recentImprovements.map((imp) => (
                        <span
                          key={imp.skillId}
                          className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800"
                        >
                          {imp.skillName} +{imp.recentDelta} recent
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  <h4 className="text-xs font-black uppercase tracking-wider text-rose-700">
                    Needs Attention
                  </h4>
                  {adaptive.weakestSkills.length === 0 ? (
                    <p className="text-xs text-slate-500 p-4 rounded-2xl bg-slate-50">
                      No high-priority skill weaknesses detected.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {adaptive.weakestSkills.map((wk) => (
                        <div
                          key={wk.skillId}
                          className="p-3.5 rounded-2xl bg-rose-50/50 border border-rose-200/80 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-black text-slate-900">
                              {wk.skillName}
                            </span>
                            <span className="text-xs font-black px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                              {wk.masteryScore}% ({wk.severity})
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">{wk.reason}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {adaptive.engagement && (
                <div className="pt-4 border-t border-slate-100">
                  <h4 className="text-xs font-black uppercase tracking-wider text-indigo-700 mb-3">
                    Engagement / Learning Signals
                  </h4>
                  <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-100 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-black text-slate-900">
                          {adaptive.engagement.stateLabel}
                        </span>
                        <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-white text-indigo-700 border border-indigo-200">
                          {adaptive.engagement.state}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
                        <span>
                          Confidence: {Math.round(adaptive.engagement.confidence * 100)}%
                        </span>
                        <span>•</span>
                        <span>Trend: {adaptive.engagement.trend.replace('_', ' ')}</span>
                      </div>
                    </div>
                    <p className="text-xs text-slate-700">{adaptive.engagement.reason}</p>
                    <p className="text-xs font-bold text-indigo-900">
                      Suggested teaching response: {adaptive.engagement.suggestedResponse}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {adaptive.engagement.disclaimer}
                    </p>
                  </div>
                </div>
              )}

              {adaptive.mlLearningRisk && (
                <div className="pt-4 border-t border-slate-100">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h4 className="text-xs font-black uppercase tracking-wider text-purple-700">
                      Learning Risk (Explainable AI)
                    </h4>
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800">
                      {adaptive.mlLearningRisk.estimateLabel}
                    </span>
                  </div>
                  <div className="p-4 rounded-2xl bg-purple-50/50 border border-purple-200/80 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-black text-slate-900">
                          {adaptive.mlLearningRisk.status === 'READY'
                            ? `Risk Level: ${adaptive.mlLearningRisk.riskLevel}`
                            : 'Deterministic Fallback Active'}
                        </span>
                        {adaptive.mlLearningRisk.isSyntheticTestModel && (
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                            Pipeline Test Model
                          </span>
                        )}
                      </div>
                      {adaptive.mlLearningRisk.probabilityPercent !== null && (
                        <span className="text-xs font-extrabold text-purple-800">
                          Estimated Struggle Likelihood: {adaptive.mlLearningRisk.probabilityPercent}%
                        </span>
                      )}
                    </div>

                    {adaptive.mlLearningRisk.topFactors.length > 0 && (
                      <div className="space-y-1">
                        <span className="text-[11px] font-bold text-slate-500">
                          Key Contributing Factors:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {adaptive.mlLearningRisk.topFactors.map((factor) => (
                            <span
                              key={factor.feature}
                              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                                factor.direction === 'INCREASES_RISK'
                                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              }`}
                            >
                              {factor.label} ({factor.direction === 'INCREASES_RISK' ? '+' : '-'})
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <p className="text-xs font-bold text-purple-950">
                      Suggested teaching response: {adaptive.mlLearningRisk.suggestedAction}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {adaptive.mlLearningRisk.disclaimer}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {assignments && assignments.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
              <h3 className="font-black text-slate-900 text-lg mb-4 flex items-center gap-2">
                <Target className="w-5 h-5 text-brand-600" />
                <span>Class Assignments</span>
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-400 uppercase font-extrabold">
                      <th className="py-2 pr-3">Assignment</th>
                      <th className="py-2 pr-3">Class</th>
                      <th className="py-2 pr-3">Type</th>
                      <th className="py-2 pr-3">Due</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {assignments.map((a) => (
                      <tr key={a.id}>
                        <td className="py-3 pr-3 font-bold text-slate-900">{a.title}</td>
                        <td className="py-3 pr-3 text-slate-600">{a.className}</td>
                        <td className="py-3 pr-3 text-slate-600">{a.contentType}</td>
                        <td className="py-3 pr-3 text-slate-500">
                          {a.dueAt ? new Date(a.dueAt).toLocaleDateString() : 'No deadline'}
                        </td>
                        <td className="py-3">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                              a.studentStatus === 'COMPLETED'
                                ? 'bg-emerald-100 text-emerald-700'
                                : a.studentStatus === 'OVERDUE'
                                  ? 'bg-rose-100 text-rose-700'
                                  : a.studentStatus === 'IN_PROGRESS'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {a.studentStatus.replace('_', ' ')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <ActivityFeed
            activities={recentActivity}
            title="Recent Achievements & Activity"
            subtitle="Verified lessons, solved puzzles, games, and tournament milestones"
          />
        </div>
      )}

      {activeTab === 'LEARNING' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-slate-900 text-lg flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-brand-600" />
                <span>Curriculum Lessons ({learning.completionPercentage}%)</span>
              </h3>
              <span className="text-xs font-bold text-slate-500">
                {learning.completedCount} / {learning.totalPublished} completed
              </span>
            </div>

            {learning.lessons.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                No lessons started yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {learning.lessons.map((lesson) => (
                  <div
                    key={lesson.lessonId}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">{lesson.title}</p>
                      <p className="text-xs text-slate-500">
                        {lesson.category.replace(/_/g, ' ')} • {lesson.difficulty}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                        lesson.isCompleted
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {lesson.isCompleted ? 'Completed' : 'In Progress'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-slate-900 text-lg flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span>Recent Puzzle Attempts</span>
              </h3>
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">
                {puzzles.accuracy}% Accuracy
              </span>
            </div>

            {puzzles.recentAttempts.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                No puzzle attempts recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {puzzles.recentAttempts.map((pa) => (
                  <div key={pa.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-slate-900">{pa.title}</p>
                      <p className="text-xs text-slate-500">
                        {pa.theme.replace(/_/g, ' ')} • Difficulty {pa.difficulty} •{' '}
                        {pa.mistakes} mistakes
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                        pa.solved
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {pa.solved ? 'Solved' : 'Attempted'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'CHESS' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-slate-900 text-lg flex items-center gap-2">
                <Gamepad2 className="w-5 h-5 text-indigo-600" />
                <span>Recent Games</span>
              </h3>
              <span className="text-xs font-bold text-slate-500">
                {chess.gamesWon}W - {chess.gamesLost}L - {chess.gamesDrawn}D
              </span>
            </div>

            {chess.recentGames.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                No completed chess games yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {chess.recentGames.map((g) => (
                  <div key={g.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        vs {g.opponentName} ({g.gameMode})
                      </p>
                      <p className="text-xs text-slate-500">
                        Played {g.playerColor} • {g.moveCount} moves •{' '}
                        {g.terminationReason?.replace(/_/g, ' ') || 'Completed'}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                        g.outcome === 'WIN'
                          ? 'bg-emerald-100 text-emerald-700'
                          : g.outcome === 'DRAW'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {g.outcome}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-slate-900 text-lg flex items-center gap-2">
                <Swords className="w-5 h-5 text-amber-600" />
                <span>Tournament Participation</span>
              </h3>
              <span className="text-xs font-bold text-amber-700 bg-amber-50 px-3 py-1 rounded-full">
                {chess.tournaments.length} tournaments
              </span>
            </div>

            {chess.tournaments.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                No tournaments joined yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {chess.tournaments.map((t) => (
                  <div
                    key={t.tournamentId}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                        {t.participantStatus === 'CHAMPION' && (
                          <Trophy className="w-4 h-4 text-amber-500" />
                        )}
                        <span>{t.name}</span>
                      </p>
                      <p className="text-xs text-slate-500">
                        Record: {t.wins}W - {t.losses}L
                        {t.rank ? ` • Rank #${t.rank}` : ''}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                        t.participantStatus === 'CHAMPION'
                          ? 'bg-amber-100 text-amber-800'
                          : t.participantStatus === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {t.participantStatus}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'BADGES' && <BadgeShowcase badges={badges} />}
    </div>
  );
};
