'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  BookOpen,
  ClipboardList,
  Copy,
  Check,
  Gamepad2,
  GraduationCap,
  Plus,
  Puzzle,
  RefreshCw,
  Swords,
  Users,
  ArrowRight,
  Activity,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Navbar } from '@/components/Navbar';
import { ActivityFeed, StatCard } from '@/components/dashboard';
import { TeacherService } from '@/services/teacher.service';
import {
  CurriculumOptionsResponse,
  TeacherDashboardResponse,
} from '@/types/teacher.types';

export default function TeacherDashboardPage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();

  const [dashboard, setDashboard] = useState<TeacherDashboardResponse | null>(null);
  const [curriculum, setCurriculum] = useState<CurriculumOptionsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Quick Create Class modal state
  const [showCreateClass, setShowCreateClass] = useState(false);
  const [className, setClassName] = useState('');
  const [classGrade, setClassGrade] = useState('All Ages');
  const [classDesc, setClassDesc] = useState('');
  const [isCreatingClass, setIsCreatingClass] = useState(false);

  // Quick Create Assignment modal state
  const [showCreateAssignment, setShowCreateAssignment] = useState(false);
  const [assignClassId, setAssignClassId] = useState('');
  const [assignType, setAssignType] = useState<'LESSON' | 'PUZZLE'>('LESSON');
  const [assignTargetId, setAssignTargetId] = useState('');
  const [assignTitle, setAssignTitle] = useState('');
  const [assignDueAt, setAssignDueAt] = useState('');
  const [isCreatingAssignment, setIsCreatingAssignment] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user || user.role !== 'TEACHER') {
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      const [dashRes, currRes] = await Promise.all([
        TeacherService.getDashboard(),
        TeacherService.getCurriculumOptions(),
      ]);
      setDashboard(dashRes);
      setCurriculum(currRes);

      const firstActive = dashRes.classPerformanceSummary.find((c) => c.isActive);
      if (firstActive && !assignClassId) {
        setAssignClassId(firstActive.id);
      }
      if (currRes.lessons.length > 0 && !assignTargetId) {
        setAssignTargetId(currRes.lessons[0].id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load teacher dashboard.');
    } finally {
      setIsLoading(false);
    }
  }, [user, assignClassId, assignTargetId]);

  useEffect(() => {
    if (!isAuthLoading && !user) {
      router.push('/login');
    }
  }, [user, isAuthLoading, router]);

  useEffect(() => {
    if (user && user.role === 'TEACHER') {
      loadData();
    } else if (user) {
      setIsLoading(false);
    }
  }, [user, loadData]);

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!className.trim()) return;
    try {
      setIsCreatingClass(true);
      setError(null);
      await TeacherService.createClass({
        name: className.trim(),
        gradeLevel: classGrade.trim() || 'All Ages',
        description: classDesc.trim(),
      });
      setClassName('');
      setClassDesc('');
      setShowCreateClass(false);
      setActionMsg('Class created! Share the join code with your students.');
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create class.');
    } finally {
      setIsCreatingClass(false);
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignClassId || !assignTargetId) return;
    try {
      setIsCreatingAssignment(true);
      setError(null);
      await TeacherService.createAssignment({
        classId: assignClassId,
        contentType: assignType,
        lessonId: assignType === 'LESSON' ? assignTargetId : null,
        puzzleId: assignType === 'PUZZLE' ? assignTargetId : null,
        title: assignTitle.trim() || undefined,
        dueAt: assignDueAt ? new Date(assignDueAt).toISOString() : null,
      });
      setAssignTitle('');
      setAssignDueAt('');
      setShowCreateAssignment(false);
      setActionMsg('Assignment published to class.');
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create assignment.');
    } finally {
      setIsCreatingAssignment(false);
    }
  };

  if (isAuthLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-12 h-12 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (user.role !== 'TEACHER') {
    return (
      <div className="min-h-screen bg-slate-50">
        <Navbar />
        <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-black text-slate-900">Teacher Access Only</h1>
          <p className="text-sm text-slate-600">
            This workspace is restricted to academy teachers and coaches.
          </p>
          <Link
            href="/dashboard"
            className="inline-flex items-center px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-bold"
          >
            Return to Your Portal
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/70 pb-16">
      <Navbar />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        {/* Header Hero */}
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-brand-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-amber-300 text-xs font-extrabold">
              <GraduationCap className="w-4 h-4" />
              <span>{dashboard?.teacher.title || 'Academy Coach'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Welcome, {dashboard?.teacher.displayName || user.username}
            </h1>
            <p className="text-sm text-slate-300 max-w-2xl">
              Manage chess classes, assign curated lessons and tactical puzzles, and track every student&apos;s steady growth.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setShowCreateClass((v) => !v);
                setShowCreateAssignment(false);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-black shadow-md transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>New Class</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowCreateAssignment((v) => !v);
                setShowCreateClass(false);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-sm font-bold border border-white/20 transition-colors"
            >
              <ClipboardList className="w-4 h-4" />
              <span>Assign Practice</span>
            </button>

            <Link
              href="/teacher/classes"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-slate-900 text-sm font-bold shadow-sm hover:bg-slate-100 transition-colors"
            >
              <span>All Classes</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        {actionMsg && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-bold flex items-center justify-between">
            <span>{actionMsg}</span>
            <button
              type="button"
              onClick={() => setActionMsg(null)}
              className="text-xs underline text-emerald-700"
            >
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-bold flex items-center justify-between gap-4">
            <span className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </span>
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-white border border-rose-200 text-xs"
            >
              <RefreshCw className="w-3 h-3" />
              Retry
            </button>
          </div>
        )}

        {/* Quick Create Class Panel */}
        {showCreateClass && (
          <form
            onSubmit={handleCreateClass}
            className="bg-white rounded-3xl border border-brand-200 p-6 shadow-md space-y-4"
          >
            <h2 className="font-black text-slate-900 text-lg">Create New Chess Class</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Class Name *
                </label>
                <input
                  type="text"
                  required
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="e.g. Tuesday Knights"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Grade / Skill Cohort
                </label>
                <input
                  type="text"
                  value={classGrade}
                  onChange={(e) => setClassGrade(e.target.value)}
                  placeholder="e.g. Ages 8-11 / Beginner"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                Description
              </label>
              <input
                type="text"
                value={classDesc}
                onChange={(e) => setClassDesc(e.target.value)}
                placeholder="Focus areas for this cohort"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateClass(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreatingClass}
                className="px-5 py-2 rounded-xl text-xs font-black bg-brand-600 hover:bg-brand-700 text-white disabled:opacity-50"
              >
                {isCreatingClass ? 'Creating...' : 'Create Class'}
              </button>
            </div>
          </form>
        )}

        {/* Quick Create Assignment Panel */}
        {showCreateAssignment && (
          <form
            onSubmit={handleCreateAssignment}
            className="bg-white rounded-3xl border border-indigo-200 p-6 shadow-md space-y-4"
          >
            <h2 className="font-black text-slate-900 text-lg">Assign Lesson or Puzzle</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Class *
                </label>
                <select
                  value={assignClassId}
                  onChange={(e) => setAssignClassId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                  required
                >
                  <option value="">Select class...</option>
                  {dashboard?.classPerformanceSummary
                    .filter((c) => c.isActive)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Content Type
                </label>
                <select
                  value={assignType}
                  onChange={(e) => {
                    const nextType = e.target.value as 'LESSON' | 'PUZZLE';
                    setAssignType(nextType);
                    const first =
                      nextType === 'LESSON'
                        ? curriculum?.lessons[0]?.id
                        : curriculum?.puzzles[0]?.id;
                    setAssignTargetId(first || '');
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                >
                  <option value="LESSON">Lesson</option>
                  <option value="PUZZLE">Puzzle</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Select {assignType === 'LESSON' ? 'Lesson' : 'Puzzle'} *
                </label>
                <select
                  value={assignTargetId}
                  onChange={(e) => setAssignTargetId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                  required
                >
                  {assignType === 'LESSON'
                    ? curriculum?.lessons.map((l) => (
                        <option key={l.id} value={l.id}>
                          #{l.order} {l.title}
                        </option>
                      ))
                    : curriculum?.puzzles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title} ({p.theme})
                        </option>
                      ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Due Date (Optional)
                </label>
                <input
                  type="datetime-local"
                  value={assignDueAt}
                  onChange={(e) => setAssignDueAt(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                Custom Assignment Title (Optional)
              </label>
              <input
                type="text"
                value={assignTitle}
                onChange={(e) => setAssignTitle(e.target.value)}
                placeholder="Defaults to selected lesson or puzzle title"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateAssignment(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreatingAssignment}
                className="px-5 py-2 rounded-xl text-xs font-black bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
              >
                {isCreatingAssignment ? 'Assigning...' : 'Publish Assignment'}
              </button>
            </div>
          </form>
        )}

        {isLoading ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 bg-slate-200 rounded-2xl" />
            ))}
          </div>
        ) : dashboard && (
          <>
            {/* KPI Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
              <StatCard
                title="Classes"
                value={dashboard.metrics.activeClasses}
                subtitle={`${dashboard.metrics.totalClasses} total`}
                icon={GraduationCap}
                color="brand"
              />
              <StatCard
                title="Students"
                value={dashboard.metrics.totalStudents}
                subtitle={`${dashboard.metrics.activeStudents} active (7d)`}
                icon={Users}
                color="purple"
              />
              <StatCard
                title="Lessons Done"
                value={dashboard.metrics.lessonsCompleted}
                subtitle="Across active rosters"
                icon={BookOpen}
                color="brand"
              />
              <StatCard
                title="Puzzles Solved"
                value={dashboard.metrics.puzzlesSolved}
                subtitle="Tactical mastery"
                icon={Puzzle}
                color="emerald"
              />
              <StatCard
                title="Assignments"
                value={dashboard.metrics.totalAssignments}
                subtitle="Active class tasks"
                icon={ClipboardList}
                color="amber"
              />
              <StatCard
                title="Tournaments"
                value={dashboard.metrics.tournamentEntries}
                subtitle={`${dashboard.metrics.tournamentsJoined} events joined`}
                icon={Swords}
                color="rose"
              />
            </div>

            {/* Class Performance Summary */}
            <section className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-black text-slate-900 text-lg">Class Performance Summary</h2>
                  <p className="text-xs text-slate-500">
                    Click any class to manage students, assignments, and join codes
                  </p>
                </div>
                <Link
                  href="/teacher/classes"
                  className="text-xs font-extrabold text-brand-600 hover:underline"
                >
                  Manage All Classes →
                </Link>
              </div>

              {dashboard.classPerformanceSummary.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-2">
                  <p className="font-bold text-slate-700 text-sm">No classes created yet</p>
                  <p className="text-xs text-slate-500">
                    Create your first class to generate a student join code and start tracking progress.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 text-slate-400 uppercase font-extrabold">
                        <th className="py-2.5 pr-4">Class</th>
                        <th className="py-2.5 pr-4">Join Code</th>
                        <th className="py-2.5 pr-4">Students</th>
                        <th className="py-2.5 pr-4">Avg Rating</th>
                        <th className="py-2.5 pr-4">Lessons</th>
                        <th className="py-2.5 pr-4">Puzzles</th>
                        <th className="py-2.5 pr-4">Task Completion</th>
                        <th className="py-2.5 text-right">Workspace</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dashboard.classPerformanceSummary.map((cls) => (
                        <tr key={cls.id} className={!cls.isActive ? 'opacity-60' : ''}>
                          <td className="py-3.5 pr-4">
                            <div className="font-black text-slate-900 text-sm">{cls.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {cls.gradeLevel} {!cls.isActive ? '• Archived' : ''}
                            </div>
                          </td>
                          <td className="py-3.5 pr-4">
                            <button
                              type="button"
                              onClick={() => handleCopyCode(cls.joinCode)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-mono font-bold text-slate-800"
                            >
                              <span>{cls.joinCode}</span>
                              {copiedCode === cls.joinCode ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3 text-slate-400" />
                              )}
                            </button>
                          </td>
                          <td className="py-3.5 pr-4 font-bold text-slate-800">{cls.studentCount}</td>
                          <td className="py-3.5 pr-4 font-bold text-slate-800">{cls.avgRating}</td>
                          <td className="py-3.5 pr-4 font-bold text-slate-800">{cls.lessonsCompleted}</td>
                          <td className="py-3.5 pr-4 font-bold text-slate-800">{cls.puzzlesSolved}</td>
                          <td className="py-3.5 pr-4">
                            <div className="flex items-center gap-2">
                              <div className="w-20 h-2 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className="h-full bg-emerald-500 rounded-full"
                                  style={{ width: `${cls.assignmentCompletionRate}%` }}
                                />
                              </div>
                              <span className="font-bold text-slate-700">
                                {cls.assignmentCompletionRate}%
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 text-right">
                            <Link
                              href={`/teacher/classes/${cls.id}`}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 font-extrabold"
                            >
                              <span>Open</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Student Highlights & Recent Games */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
                <h2 className="font-black text-slate-900 text-lg flex items-center gap-2">
                  <Activity className="w-5 h-5 text-purple-600" />
                  <span>Student Progress Highlights</span>
                </h2>
                {dashboard.studentHighlights.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    No enrolled students yet. Share a class join code to get started!
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {dashboard.studentHighlights.map((st) => (
                      <Link
                        key={st.id}
                        href={`/teacher/students/${st.id}`}
                        className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50 px-2 rounded-xl transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <span className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center text-lg">
                            {st.avatar || '♟️'}
                          </span>
                          <div>
                            <p className="text-sm font-black text-slate-900">{st.displayName}</p>
                            <p className="text-xs text-slate-500">
                              Lv {st.level} • {st.xp} XP • {st.lessonsCompleted} lessons •{' '}
                              {st.puzzlesSolved} puzzles ({st.puzzleAccuracy}% acc)
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-black text-brand-600">View →</span>
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              <section className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
                <h2 className="font-black text-slate-900 text-lg flex items-center gap-2">
                  <Gamepad2 className="w-5 h-5 text-indigo-600" />
                  <span>Recent Student Chess Games</span>
                </h2>
                {dashboard.recentGames.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    Recent completed games by your students will appear here.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {dashboard.recentGames.map((g) => (
                      <div key={g.id} className="py-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold text-slate-900">
                            {g.whitePlayerName} vs {g.blackPlayerName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {g.gameMode} • {g.terminationReason?.replace(/_/g, ' ') || 'Completed'}
                          </p>
                        </div>
                        <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                          {g.result.replace(/_/g, ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Normalized Activity Feed */}
            <ActivityFeed
              activities={dashboard.recentActivity}
              title="Recent Student Activity"
              subtitle="Verified milestones across your academy classes"
              emptyDescription="Once students join your classes and complete lessons, puzzles, or games, their activity appears here."
            />
          </>
        )}
      </main>
    </div>
  );
}
