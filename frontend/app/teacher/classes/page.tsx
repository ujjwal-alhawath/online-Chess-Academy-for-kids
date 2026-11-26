'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Archive,
  ArrowRight,
  Check,
  Copy,
  GraduationCap,
  Plus,
  RotateCcw,
  Users,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Navbar } from '@/components/Navbar';
import { TeacherService } from '@/services/teacher.service';
import { TeacherClassSummary } from '@/types/teacher.types';

export default function TeacherClassesPage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();

  const [classes, setClasses] = useState<TeacherClassSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [gradeLevel, setGradeLevel] = useState('All Ages');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadClasses = useCallback(async () => {
    if (!user || user.role !== 'TEACHER') {
      setIsLoading(false);
      return;
    }
    try {
      setIsLoading(true);
      const res = await TeacherService.listClasses();
      setClasses(res.classes);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load classes.');
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!isAuthLoading && !user) router.push('/login');
  }, [user, isAuthLoading, router]);

  useEffect(() => {
    if (user && user.role === 'TEACHER') loadClasses();
  }, [user, loadClasses]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      setIsSubmitting(true);
      setError(null);
      await TeacherService.createClass({
        name: name.trim(),
        gradeLevel: gradeLevel.trim() || 'All Ages',
        description: description.trim(),
      });
      setName('');
      setDescription('');
      await loadClasses();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create class.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (cls: TeacherClassSummary) => {
    try {
      setError(null);
      if (cls.isActive) {
        await TeacherService.archiveClass(cls.id);
      } else {
        await TeacherService.updateClass(cls.id, { isActive: true });
      }
      await loadClasses();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  if (isAuthLoading || !user || user.role !== 'TEACHER') {
    return null;
  }

  return (
    <div className="min-h-screen bg-slate-50/70 pb-16">
      <Navbar />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link href="/teacher" className="text-xs font-bold text-brand-600 hover:underline">
              ← Back to Teacher Hub
            </Link>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 mt-1 flex items-center gap-2">
              <GraduationCap className="w-7 h-7 text-brand-600" />
              <span>My Chess Classes</span>
            </h1>
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-bold">
            {error}
          </div>
        )}

        {/* Create Class Card */}
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4"
        >
          <h2 className="font-black text-slate-900 text-base flex items-center gap-2">
            <Plus className="w-4 h-4 text-brand-600" />
            <span>Create a New Class</span>
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Class Name (e.g. Pawn Pioneers)"
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm"
            />
            <input
              type="text"
              value={gradeLevel}
              onChange={(e) => setGradeLevel(e.target.value)}
              placeholder="Grade / Level (e.g. Grades 3-5)"
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm"
            />
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description (optional)"
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-black shadow-xs disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>{isSubmitting ? 'Creating...' : 'Create Class'}</span>
            </button>
          </div>
        </form>

        {/* Class Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-44 bg-slate-200 rounded-3xl" />
            ))}
          </div>
        ) : classes.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-2">
            <p className="font-black text-slate-800">No classes yet</p>
            <p className="text-xs text-slate-500">
              Create your first class above to receive a shareable join code for your students.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {classes.map((cls) => (
              <div
                key={cls.id}
                className={`bg-white rounded-3xl border p-6 shadow-sm flex flex-col justify-between gap-4 ${
                  cls.isActive ? 'border-slate-200' : 'border-slate-200 bg-slate-50/70 opacity-75'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-100">
                        {cls.gradeLevel}
                      </span>
                      <h3 className="text-lg font-black text-slate-900 mt-1">{cls.name}</h3>
                    </div>
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                        cls.isActive
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {cls.isActive ? 'Active' : 'Archived'}
                    </span>
                  </div>

                  {cls.description && (
                    <p className="text-xs text-slate-600 line-clamp-2">{cls.description}</p>
                  )}

                  <div className="flex items-center justify-between bg-slate-50 rounded-2xl p-3 border border-slate-200/80">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Join Code
                      </span>
                      <span className="font-mono font-black text-sm text-slate-900">
                        {cls.joinCode}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyCode(cls.joinCode)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100"
                    >
                      {copiedCode === cls.joinCode ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center gap-4 text-xs font-bold text-slate-600">
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-brand-600" />
                      {cls.studentCount} students
                    </span>
                    <span>•</span>
                    <span>{cls.assignmentCount} active assignments</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(cls)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-slate-800"
                  >
                    {cls.isActive ? (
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

                  <Link
                    href={`/teacher/classes/${cls.id}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black"
                  >
                    <span>Open Class</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
