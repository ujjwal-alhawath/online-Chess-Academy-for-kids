'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  LogOut as LeaveIcon,
  PlusCircle,
  Puzzle,
  Users,
} from 'lucide-react';
import { StudentService } from '@/services/student.service';
import { StudentAssignmentItem, StudentClassItem } from '@/types/student.types';

export const StudentClassesCard: React.FC = () => {
  const [classes, setClasses] = useState<StudentClassItem[]>([]);
  const [assignments, setAssignments] = useState<StudentAssignmentItem[]>([]);
  const [joinCode, setJoinCode] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isJoining, setIsJoining] = useState(false);
  const [leavingId, setLeavingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);
      const [classesRes, assignmentsRes] = await Promise.all([
        StudentService.getClasses(),
        StudentService.getAssignments(),
      ]);
      if (classesRes.success) setClasses(classesRes.classes);
      if (assignmentsRes.success) setAssignments(assignmentsRes.assignments);
    } catch (err) {
      console.error('Failed to load classes/assignments:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (!cleaned) {
      setMessage({ type: 'error', text: 'Enter the class join code given by your coach.' });
      return;
    }

    try {
      setIsJoining(true);
      setMessage(null);
      const res = await StudentService.joinClass(cleaned);
      setJoinCode('');
      setMessage({ type: 'success', text: res.message });
      await loadData();
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to join class.',
      });
    } finally {
      setIsJoining(false);
    }
  };

  const handleLeave = async (classId: string, className: string) => {
    try {
      setLeavingId(classId);
      setMessage(null);
      await StudentService.leaveClass(classId);
      setMessage({ type: 'success', text: `Left "${className}". Your learning progress is kept.` });
      await loadData();
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not leave class.',
      });
    } finally {
      setLeavingId(null);
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-7 shadow-sm space-y-6">
      {/* Header + Join Form */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-purple-50 text-purple-600 border border-purple-100">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-black text-slate-900 text-lg">My Chess Classes &amp; Assignments</h3>
            <p className="text-xs text-slate-500 font-medium">
              Join your coach&apos;s class using a join code to unlock assigned practice
            </p>
          </div>
        </div>

        <form onSubmit={handleJoin} className="flex items-center gap-2">
          <input
            type="text"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder="Class Code (e.g. ABCD1234)"
            maxLength={20}
            className="px-3.5 py-2 border border-slate-200 rounded-xl text-xs font-mono uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-brand-500 w-48"
          />
          <button
            type="submit"
            disabled={isJoining}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-brand-600 hover:bg-brand-700 text-white shadow-xs transition-colors disabled:opacity-50"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>{isJoining ? 'Joining...' : 'Join Class'}</span>
          </button>
        </form>
      </div>

      {message && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {isLoading ? (
        <div className="h-24 bg-slate-100 rounded-2xl animate-pulse" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Enrolled Classes */}
          <div className="space-y-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-purple-600" />
              <span>Enrolled Classes ({classes.length})</span>
            </h4>
            {classes.length === 0 ? (
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/70 text-xs text-slate-500 text-center">
                You haven&apos;t joined a class yet. Ask your chess coach for a join code!
              </div>
            ) : (
              <div className="space-y-2.5">
                {classes.map((cls) => (
                  <div
                    key={cls.id}
                    className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-black text-slate-900">{cls.name}</p>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">
                          {cls.gradeLevel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Coach: <span className="font-semibold text-slate-700">{cls.teacherName}</span> •{' '}
                        {cls.activeAssignmentsCount} active assignment(s)
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={leavingId === cls.id}
                      onClick={() => handleLeave(cls.id, cls.name)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-slate-500 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 transition-colors"
                    >
                      <LeaveIcon className="w-3 h-3" />
                      <span>{leavingId === cls.id ? 'Leaving...' : 'Leave'}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Assigned Lessons & Puzzles */}
          <div className="space-y-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <ClipboardList className="w-3.5 h-3.5 text-brand-600" />
              <span>Coach Assignments ({assignments.length})</span>
            </h4>
            {assignments.length === 0 ? (
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/70 text-xs text-slate-500 text-center">
                No class assignments right now. Keep practicing on your Learning Path!
              </div>
            ) : (
              <div className="space-y-2.5">
                {assignments.map((a) => (
                  <div
                    key={a.id}
                    className="p-4 rounded-2xl border border-slate-200 bg-white flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                          {a.contentType === 'LESSON' ? (
                            <BookOpen className="w-3 h-3 text-brand-600" />
                          ) : (
                            <Puzzle className="w-3 h-3 text-emerald-600" />
                          )}
                          {a.contentType}
                        </span>
                        <p className="text-sm font-black text-slate-900 truncate">{a.title}</p>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {a.className}
                        {a.dueAt ? ` • Due ${new Date(a.dueAt).toLocaleDateString()}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-black ${
                          a.status === 'COMPLETED'
                            ? 'bg-emerald-100 text-emerald-700'
                            : a.status === 'OVERDUE'
                              ? 'bg-rose-100 text-rose-700'
                              : a.status === 'IN_PROGRESS'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-brand-50 text-brand-700'
                        }`}
                      >
                        {a.status.replace('_', ' ')}
                      </span>
                      {a.status !== 'COMPLETED' && (
                        <Link
                          href={a.actionHref}
                          className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
                        >
                          Practice
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
