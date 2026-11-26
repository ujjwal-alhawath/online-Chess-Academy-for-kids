'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  Link2,
  Shield,
  Unlink,
  Users,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Navbar } from '@/components/Navbar';
import { ActivityFeed, StudentDetailPanel } from '@/components/dashboard';
import { ParentService } from '@/services/parent.service';
import { ParentDashboardResponse } from '@/types/parent.types';
import { SafeStudentDetailResponse } from '@/types/teacher.types';

export default function ParentDashboardPage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading, refreshUser } = useAuth();

  const [dashboard, setDashboard] = useState<ParentDashboardResponse | null>(null);
  const [selectedChildId, setSelectedChildId] = useState<string>('');
  const [selectedChildDetail, setSelectedChildDetail] =
    useState<Omit<SafeStudentDetailResponse, 'success'> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingChild, setIsLoadingChild] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Child Linking Form State
  const [linkCode, setLinkCode] = useState('');
  const [isLinking, setIsLinking] = useState(false);
  const [linkFeedback, setLinkFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [confirmUnlinkId, setConfirmUnlinkId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!user || user.role !== 'PARENT') {
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      const res = await ParentService.getDashboard();
      setDashboard(res);

      if (res.children.length > 0) {
        const nextId =
          res.children.some((c) => c.id === selectedChildId)
            ? selectedChildId
            : res.children[0].id;
        setSelectedChildId(nextId);
        if (
          res.primaryChildDetail &&
          nextId === res.children[0].id
        ) {
          setSelectedChildDetail(res.primaryChildDetail);
        } else {
          const detail = await ParentService.getChildDetail(nextId);
          setSelectedChildDetail(detail);
        }
      } else {
        setSelectedChildId('');
        setSelectedChildDetail(null);
        setShowLinkForm(true);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load parent dashboard.');
    } finally {
      setIsLoading(false);
    }
  }, [user, selectedChildId]);

  useEffect(() => {
    if (!isAuthLoading && !user) router.push('/login');
  }, [user, isAuthLoading, router]);

  useEffect(() => {
    if (user && user.role === 'PARENT') {
      loadDashboard();
    } else if (user) {
      setIsLoading(false);
    }
  }, [user, loadDashboard]);

  const handleSelectChild = async (childId: string) => {
    if (childId === selectedChildId) return;
    setSelectedChildId(childId);
    try {
      setIsLoadingChild(true);
      const detail = await ParentService.getChildDetail(childId);
      setSelectedChildDetail(detail);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load child progress.');
    } finally {
      setIsLoadingChild(false);
    }
  };

  const handleLinkChild = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = linkCode.trim().toUpperCase();
    if (!cleaned) {
      setLinkFeedback({ type: 'error', text: 'Enter your child’s link code first.' });
      return;
    }
    try {
      setIsLinking(true);
      setLinkFeedback(null);
      const res = await ParentService.linkChild(cleaned);
      setLinkCode('');
      setLinkFeedback({ type: 'success', text: res.message || 'Child linked successfully!' });
      await refreshUser();
      await loadDashboard();
    } catch (err: unknown) {
      setLinkFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to link child account.',
      });
    } finally {
      setIsLinking(false);
    }
  };

  const handleUnlink = async (studentId: string) => {
    try {
      setError(null);
      await ParentService.unlinkChild(studentId);
      setConfirmUnlinkId(null);
      setLinkFeedback({
        type: 'success',
        text: 'Child unlinked. Their academy progress remains safe on their account.',
      });
      await refreshUser();
      await loadDashboard();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not unlink child account.');
    }
  };

  if (isAuthLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-12 h-12 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (user.role !== 'PARENT') {
    return (
      <div className="min-h-screen bg-slate-50">
        <Navbar />
        <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
          <h1 className="text-2xl font-black text-slate-900">Parent Access Only</h1>
          <p className="text-sm text-slate-600">
            This portal is reserved for parent and guardian accounts.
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
        {/* Hero */}
        <div className="bg-gradient-to-r from-indigo-900 via-brand-900 to-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-emerald-300 text-xs font-extrabold">
              <Shield className="w-4 h-4" />
              <span>Parent &amp; Guardian Portal</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Hello, {dashboard?.parent.displayName || user.username}
            </h1>
            <p className="text-sm text-slate-300 max-w-2xl">
              Follow your child&apos;s chess growth, tactical problem solving, daily practice streaks, and academy milestones safely.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowLinkForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-black shadow-md transition-colors self-start lg:self-auto"
          >
            <Link2 className="w-4 h-4" />
            <span>{showLinkForm ? 'Hide Link Form' : 'Connect Child Account'}</span>
          </button>
        </div>

        {error && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-bold">
            {error}
          </div>
        )}

        {linkFeedback && (
          <div
            className={`p-4 rounded-2xl border text-sm font-bold flex items-center gap-2 ${
              linkFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {linkFeedback.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
            )}
            <span>{linkFeedback.text}</span>
          </div>
        )}

        {/* Connect Child Card */}
        {showLinkForm && (
          <div className="bg-white rounded-3xl border border-indigo-100 p-6 shadow-sm space-y-4">
            <div>
              <h2 className="font-black text-slate-900 text-lg flex items-center gap-2">
                <Link2 className="w-5 h-5 text-emerald-600" />
                <span>Connect Child Using Parent Link Code</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Ask your child to sign in to their Student Dashboard and share the Secret Link Code shown in their Parent &amp; Coach Connection card.
              </p>
            </div>
            <form onSubmit={handleLinkChild} className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={linkCode}
                onChange={(e) => setLinkCode(e.target.value.toUpperCase())}
                placeholder="Enter secret link code"
                maxLength={16}
                className="flex-1 px-4 py-3 border border-slate-200 rounded-2xl text-sm font-mono uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={isLinking}
                className="px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-sm disabled:opacity-50"
              >
                {isLinking ? 'Connecting...' : 'Link Child'}
              </button>
            </form>
          </div>
        )}

        {isLoading ? (
          <div className="h-56 bg-slate-200 rounded-3xl animate-pulse" />
        ) : dashboard && dashboard.children.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-3 shadow-sm">
            <Users className="w-10 h-10 text-indigo-500 mx-auto" />
            <h2 className="text-xl font-black text-slate-900">No Linked Children Yet</h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Use your child&apos;s secret link code above to safely connect their academy profile and monitor their learning journey.
            </p>
          </div>
        ) : dashboard ? (
          <>
            {/* Child Switcher Strip */}
            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-400 mr-1">
                  Linked Children:
                </span>
                {dashboard.children.map((child) => (
                  <button
                    key={child.id}
                    type="button"
                    onClick={() => handleSelectChild(child.id)}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-black transition-all ${
                      selectedChildId === child.id
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <span>{child.avatar || '♟️'}</span>
                    <span>{child.displayName}</span>
                    <span className="opacity-75">• {child.rating}</span>
                  </button>
                ))}
              </div>

              {selectedChildId && (
                <div className="flex items-center gap-2">
                  <Link
                    href={`/parent/children/${selectedChildId}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                  >
                    <span>Dedicated View</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>

                  {confirmUnlinkId === selectedChildId ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleUnlink(selectedChildId)}
                        className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-black"
                      >
                        Confirm Unlink
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmUnlinkId(null)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-xs font-bold text-slate-600"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmUnlinkId(selectedChildId)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-rose-600 hover:bg-rose-50 text-xs font-bold"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                      <span>Unlink</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {isLoadingChild ? (
              <div className="h-64 bg-slate-200 rounded-3xl animate-pulse" />
            ) : selectedChildDetail ? (
              <StudentDetailPanel data={selectedChildDetail} roleLabel="Linked Child" />
            ) : null}

            {dashboard.children.length > 1 && (
              <ActivityFeed
                activities={dashboard.recentActivity}
                title="Combined Family Activity Timeline"
                subtitle="Recent milestones across all linked children"
              />
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}
