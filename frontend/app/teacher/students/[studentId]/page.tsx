'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Navbar } from '@/components/Navbar';
import { StudentDetailPanel } from '@/components/dashboard';
import { TeacherService } from '@/services/teacher.service';
import { SafeStudentDetailResponse } from '@/types/teacher.types';

export default function TeacherStudentDetailPage() {
  const params = useParams<{ studentId: string }>();
  const studentId = params?.studentId || '';
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();

  const [detail, setDetail] = useState<SafeStudentDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStudent = useCallback(async () => {
    if (!user || user.role !== 'TEACHER' || !studentId) {
      setIsLoading(false);
      return;
    }
    try {
      setIsLoading(true);
      setError(null);
      const res = await TeacherService.getStudentDetail(studentId);
      setDetail(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load student progress.');
    } finally {
      setIsLoading(false);
    }
  }, [user, studentId]);

  useEffect(() => {
    if (!isAuthLoading && !user) router.push('/login');
  }, [user, isAuthLoading, router]);

  useEffect(() => {
    if (user && user.role === 'TEACHER') loadStudent();
  }, [user, loadStudent]);

  if (isAuthLoading || !user || user.role !== 'TEACHER') return null;

  return (
    <div className="min-h-screen bg-slate-50/70 pb-16">
      <Navbar />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/teacher/classes"
            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-brand-600 hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Teacher Classes</span>
          </Link>
        </div>

        {isLoading ? (
          <div className="h-64 bg-slate-200 rounded-3xl animate-pulse" />
        ) : error ? (
          <div className="bg-white rounded-3xl border border-rose-200 p-10 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
            <h1 className="text-lg font-black text-slate-900">Unable to View Student</h1>
            <p className="text-sm text-slate-600 max-w-md mx-auto">{error}</p>
            <Link
              href="/teacher"
              className="inline-flex items-center px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
            >
              Back to Teacher Hub
            </Link>
          </div>
        ) : detail ? (
          <StudentDetailPanel data={detail} roleLabel="Enrolled Student" />
        ) : null}
      </main>
    </div>
  );
}
