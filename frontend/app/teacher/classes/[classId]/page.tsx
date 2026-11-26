'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertCircle,
  Archive,
  BookOpen,
  Check,
  ClipboardList,
  Copy,
  Plus,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Navbar } from '@/components/Navbar';
import { ActivityFeed } from '@/components/dashboard';
import { TeacherService } from '@/services/teacher.service';
import {
  CurriculumOptionsResponse,
  TeacherClassDetailResponse,
} from '@/types/teacher.types';

type Tab = 'ROSTER' | 'ASSIGNMENTS' | 'ACTIVITY';

export default function TeacherClassDetailPage() {
  const params = useParams<{ classId: string }>();
  const classId = params?.classId || '';
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();

  const [detail, setDetail] = useState<TeacherClassDetailResponse | null>(null);
  const [curriculum, setCurriculum] = useState<CurriculumOptionsResponse | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('ROSTER');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Add Student state
  const [studentQuery, setStudentQuery] = useState('');
  const [isAddingStudent, setIsAddingStudent] = useState(false);

  // Edit Class state
  const [isEditingClass, setIsEditingClass] = useState(false);
  const [editName, setEditName] = useState('');
  const [editGrade, setEditGrade] = useState('');
  const [editDesc, setEditDesc] = useState('');

  // Create Assignment state
  const [contentType, setContentType] = useState<'LESSON' | 'PUZZLE'>('LESSON');
  const [targetId, setTargetId] = useState('');
  const [assignTitle, setAssignTitle] = useState('');
  const [assignDueAt, setAssignDueAt] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);
  const [expandedAssignmentId, setExpandedAssignmentId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user || user.role !== 'TEACHER' || !classId) {
      setIsLoading(false);
      return;
    }
    try {
      setIsLoading(true);
      setError(null);
      const [detailRes, currRes] = await Promise.all([
        TeacherService.getClassDetail(classId),
        TeacherService.getCurriculumOptions(),
      ]);
      setDetail(detailRes);
      setCurriculum(currRes);
      setEditName(detailRes.class.name);
      setEditGrade(detailRes.class.gradeLevel);
      setEditDesc(detailRes.class.description);
      if (!targetId && currRes.lessons.length > 0) {
        setTargetId(currRes.lessons[0].id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load class workspace.');
    } finally {
      setIsLoading(false);
    }
  }, [user, classId, targetId]);

  useEffect(() => {
    if (!isAuthLoading && !user) router.push('/login');
  }, [user, isAuthLoading, router]);

  useEffect(() => {
    if (user && user.role === 'TEACHER') loadData();
  }, [user, loadData]);

  const handleCopyCode = () => {
    if (!detail) return;
    navigator.clipboard.writeText(detail.class.joinCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRegenerateCode = async () => {
    try {
      setError(null);
      await TeacherService.updateClass(classId, { regenerateJoinCode: true });
      setNotice('Generated a fresh join code.');
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to regenerate code.');
    }
  };

  const handleToggleArchive = async () => {
    if (!detail) return;
    try {
      setError(null);
      if (detail.class.isActive) {
        await TeacherService.archiveClass(classId);
        setNotice('Class archived.');
      } else {
        await TeacherService.updateClass(classId, { isActive: true });
        setNotice('Class restored to active status.');
      }
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not update class status.');
    }
  };

  const handleSaveClassEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setError(null);
      await TeacherService.updateClass(classId, {
        name: editName.trim(),
        gradeLevel: editGrade.trim(),
        description: editDesc.trim(),
      });
      setIsEditingClass(false);
      setNotice('Class details updated.');
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save class updates.');
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = studentQuery.trim();
    if (!q) return;
    const isObjectId = /^[0-9a-fA-F]{24}$/.test(q);
    try {
      setIsAddingStudent(true);
      setError(null);
      await TeacherService.addStudentToClass(
        classId,
        isObjectId ? { studentId: q } : { username: q }
      );
      setStudentQuery('');
      setNotice('Student added to class roster.');
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not add student.');
    } finally {
      setIsAddingStudent(false);
    }
  };

  const handleRemoveStudent = async (studentId: string, name: string) => {
    try {
      setError(null);
      await TeacherService.removeStudentFromClass(classId, studentId);
      setNotice(`Removed ${name} from this class roster.`);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to remove student.');
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetId) return;
    try {
      setIsAssigning(true);
      setError(null);
      await TeacherService.createAssignment({
        classId,
        contentType,
        lessonId: contentType === 'LESSON' ? targetId : null,
        puzzleId: contentType === 'PUZZLE' ? targetId : null,
        title: assignTitle.trim() || undefined,
        dueAt: assignDueAt ? new Date(assignDueAt).toISOString() : null,
      });
      setAssignTitle('');
      setAssignDueAt('');
      setNotice('Assignment published.');
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not publish assignment.');
    } finally {
      setIsAssigning(false);
    }
  };

  const handleDeleteAssignment = async (assignmentId: string) => {
    try {
      setError(null);
      await TeacherService.deleteAssignment(assignmentId);
      setNotice('Assignment removed.');
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete assignment.');
    }
  };

  if (isAuthLoading || !user || user.role !== 'TEACHER') return null;

  return (
    <div className="min-h-screen bg-slate-50/70 pb-16">
      <Navbar />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-6">
        <div className="flex items-center gap-3 text-xs font-bold text-brand-600">
          <Link href="/teacher" className="hover:underline">
            Teacher Hub
          </Link>
          <span className="text-slate-300">/</span>
          <Link href="/teacher/classes" className="hover:underline">
            Classes
          </Link>
        </div>

        {error && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-bold flex items-center justify-between">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs underline text-emerald-700"
            >
              Dismiss
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="h-44 bg-slate-200 rounded-3xl animate-pulse" />
        ) : detail && (
          <>
            {/* Class Banner */}
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-black text-slate-900">{detail.class.name}</h1>
                    <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-100">
                      {detail.class.gradeLevel}
                    </span>
                    <span
                      className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full ${
                        detail.class.isActive
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {detail.class.isActive ? 'Active' : 'Archived'}
                    </span>
                  </div>
                  {detail.class.description && (
                    <p className="text-xs text-slate-600 mt-1">{detail.class.description}</p>
                  )}
                  <p className="text-xs text-slate-500 font-semibold mt-2">
                    {detail.class.studentCount} Students • Avg Rating {detail.class.avgRating} •
                    Avg XP {detail.class.avgXp}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                    <span className="text-[10px] font-bold uppercase text-slate-400">Code</span>
                    <span className="font-mono font-black text-sm text-slate-900">
                      {detail.class.joinCode}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="p-1 text-slate-600 hover:text-brand-600"
                      title="Copy join code"
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleRegenerateCode}
                      className="p-1 text-slate-500 hover:text-brand-600"
                      title="Generate new join code"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsEditingClass((v) => !v)}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                  >
                    Edit Class
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleArchive}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                  >
                    {detail.class.isActive ? (
                      <>
                        <Archive className="w-3.5 h-3.5" />
                        <span>Archive</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restore</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {isEditingClass && (
                <form
                  onSubmit={handleSaveClassEdit}
                  className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-3"
                >
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Class Name"
                    className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                  <input
                    type="text"
                    value={editGrade}
                    onChange={(e) => setEditGrade(e.target.value)}
                    placeholder="Grade Level"
                    className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      placeholder="Description"
                      className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-black"
                    >
                      Save
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-2">
              {(['ROSTER', 'ASSIGNMENTS', 'ACTIVITY'] as Tab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setActiveTab(t)}
                  className={`px-4 py-2.5 rounded-xl text-xs font-extrabold transition-colors ${
                    activeTab === t
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {t === 'ROSTER'
                    ? `Roster & Progress (${detail.roster.length})`
                    : t === 'ASSIGNMENTS'
                      ? `Assignments (${detail.assignments.length})`
                      : 'Class Activity'}
                </button>
              ))}
            </div>

            {activeTab === 'ROSTER' && (
              <div className="space-y-6">
                {/* Add Student by Username */}
                {detail.class.isActive && (
                  <form
                    onSubmit={handleAddStudent}
                    className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-xl bg-brand-50 text-brand-600">
                        <UserPlus className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-sm font-black text-slate-900">Enroll a Student</p>
                        <p className="text-xs text-slate-500">
                          Add an academy student by username, or share join code{' '}
                          <span className="font-mono font-bold">{detail.class.joinCode}</span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={studentQuery}
                        onChange={(e) => setStudentQuery(e.target.value)}
                        placeholder="Student username..."
                        className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs w-52"
                      />
                      <button
                        type="submit"
                        disabled={isAddingStudent}
                        className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-black disabled:opacity-50"
                      >
                        {isAddingStudent ? 'Adding...' : 'Add Student'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Roster Table */}
                <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
                  <h2 className="font-black text-slate-900 text-lg mb-4 flex items-center gap-2">
                    <Users className="w-5 h-5 text-brand-600" />
                    <span>Class Progress Overview</span>
                  </h2>

                  {detail.roster.length === 0 ? (
                    <p className="text-sm text-slate-500 py-8 text-center">
                      No students enrolled in this class yet.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-100 text-slate-400 uppercase font-extrabold">
                            <th className="py-2.5 pr-4">Student</th>
                            <th className="py-2.5 pr-4">Rating</th>
                            <th className="py-2.5 pr-4">Level / XP</th>
                            <th className="py-2.5 pr-4">Streak</th>
                            <th className="py-2.5 pr-4">Lessons</th>
                            <th className="py-2.5 pr-4">Puzzles</th>
                            <th className="py-2.5 pr-4">Games / Win%</th>
                            <th className="py-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {detail.roster.map((st) => (
                            <tr key={st.id}>
                              <td className="py-3.5 pr-4">
                                <div className="flex items-center gap-2.5">
                                  <span className="w-8 h-8 rounded-lg bg-brand-50 flex items-center justify-center">
                                    {st.avatar || '♟️'}
                                  </span>
                                  <div>
                                    <div className="font-black text-slate-900 text-sm">
                                      {st.displayName}
                                    </div>
                                    <div className="text-[11px] text-slate-400">@{st.username}</div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3.5 pr-4 font-bold text-slate-800">{st.rating}</td>
                              <td className="py-3.5 pr-4 font-bold text-slate-800">
                                Lv {st.level} ({st.xp} XP)
                              </td>
                              <td className="py-3.5 pr-4 font-bold text-amber-600">
                                {st.currentStreak}d
                              </td>
                              <td className="py-3.5 pr-4 font-bold text-slate-800">
                                {st.lessonsCompleted}
                              </td>
                              <td className="py-3.5 pr-4 font-bold text-slate-800">
                                {st.puzzlesSolved} ({st.puzzleAccuracy}%)
                              </td>
                              <td className="py-3.5 pr-4 font-bold text-slate-800">
                                {st.gamesPlayed} ({st.winRate}%)
                              </td>
                              <td className="py-3.5 text-right space-x-2">
                                <Link
                                  href={`/teacher/students/${st.id}`}
                                  className="inline-flex items-center px-3 py-1.5 rounded-lg bg-brand-50 text-brand-700 hover:bg-brand-100 font-extrabold"
                                >
                                  Progress
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveStudent(st.id, st.displayName)}
                                  className="inline-flex items-center px-2.5 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 font-bold"
                                >
                                  Remove
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'ASSIGNMENTS' && (
              <div className="space-y-6">
                {detail.class.isActive && (
                  <form
                    onSubmit={handleCreateAssignment}
                    className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4"
                  >
                    <h2 className="font-black text-slate-900 text-base flex items-center gap-2">
                      <Plus className="w-4 h-4 text-brand-600" />
                      <span>Create Class Assignment</span>
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <select
                        value={contentType}
                        onChange={(e) => {
                          const next = e.target.value as 'LESSON' | 'PUZZLE';
                          setContentType(next);
                          setTargetId(
                            next === 'LESSON'
                              ? curriculum?.lessons[0]?.id || ''
                              : curriculum?.puzzles[0]?.id || ''
                          );
                        }}
                        className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                      >
                        <option value="LESSON">Lesson Assignment</option>
                        <option value="PUZZLE">Puzzle Assignment</option>
                      </select>

                      <select
                        value={targetId}
                        onChange={(e) => setTargetId(e.target.value)}
                        className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm md:col-span-2"
                        required
                      >
                        {contentType === 'LESSON'
                          ? curriculum?.lessons.map((l) => (
                              <option key={l.id} value={l.id}>
                                #{l.order} {l.title} ({l.difficulty})
                              </option>
                            ))
                          : curriculum?.puzzles.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.title} ({p.theme} • {p.difficulty})
                              </option>
                            ))}
                      </select>

                      <input
                        type="datetime-local"
                        value={assignDueAt}
                        onChange={(e) => setAssignDueAt(e.target.value)}
                        className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="text"
                        value={assignTitle}
                        onChange={(e) => setAssignTitle(e.target.value)}
                        placeholder="Optional custom title"
                        className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-sm"
                      />
                      <button
                        type="submit"
                        disabled={isAssigning}
                        className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-black disabled:opacity-50"
                      >
                        {isAssigning ? 'Publishing...' : 'Publish Assignment'}
                      </button>
                    </div>
                  </form>
                )}

                <div className="space-y-4">
                  {detail.assignments.length === 0 ? (
                    <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                      No assignments published for this class yet.
                    </div>
                  ) : (
                    detail.assignments.map((a) => (
                      <div
                        key={a.id}
                        className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                                {a.contentType === 'LESSON' ? (
                                  <BookOpen className="w-3 h-3 text-brand-600" />
                                ) : (
                                  <Puzzle className="w-3 h-3 text-emerald-600" />
                                )}
                                {a.contentType}
                              </span>
                              <h3 className="font-black text-slate-900 text-base">{a.title}</h3>
                            </div>
                            <p className="text-xs text-slate-500">
                              {a.targetMeta} • {a.completedCount}/{a.totalStudents} completed (
                              {a.completionRate}%)
                              {a.dueAt ? ` • Due ${new Date(a.dueAt).toLocaleDateString()}` : ''}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedAssignmentId(
                                  expandedAssignmentId === a.id ? null : a.id
                                )
                              }
                              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                            >
                              {expandedAssignmentId === a.id ? 'Hide Roster' : 'Student Statuses'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAssignment(a.id)}
                              className="p-2 rounded-xl text-rose-600 hover:bg-rose-50"
                              title="Delete assignment"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {expandedAssignmentId === a.id && a.studentStatuses && (
                          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {a.studentStatuses.map((s) => (
                              <div
                                key={s.studentId}
                                className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 text-xs"
                              >
                                <Link
                                  href={`/teacher/students/${s.studentId}`}
                                  className="font-bold text-slate-800 hover:text-brand-600"
                                >
                                  {s.displayName}
                                </Link>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                    s.status === 'COMPLETED'
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : s.status === 'OVERDUE'
                                        ? 'bg-rose-100 text-rose-700'
                                        : s.status === 'IN_PROGRESS'
                                          ? 'bg-amber-100 text-amber-800'
                                          : 'bg-slate-200 text-slate-700'
                                  }`}
                                >
                                  {s.status.replace('_', ' ')}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {activeTab === 'ACTIVITY' && (
              <ActivityFeed
                activities={detail.recentActivity}
                title="Class Activity Stream"
                subtitle="Latest completed lessons, solved puzzles, games, and tournament milestones"
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
