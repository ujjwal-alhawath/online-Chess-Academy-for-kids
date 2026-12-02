'use client';

import React from 'react';

export default function GlobalErrorBoundary({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-8 text-center shadow-sm space-y-4">
          <h1 className="text-2xl font-black text-slate-900">Chess Hero</h1>
          <p className="text-sm text-slate-600 font-medium">
            An unexpected application error occurred. Please refresh to continue.
          </p>
          <button
            type="button"
            onClick={reset}
            className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold"
          >
            Reload App
          </button>
        </div>
      </body>
    </html>
  );
}
