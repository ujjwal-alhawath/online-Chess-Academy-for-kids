'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Crown,
  Sparkles,
  User,
  Menu,
  X,
  LayoutDashboard,
  LogOut,
  GraduationCap,
  Shield,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

export function Navbar() {
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { user, profile, logout } = useAuth();

  const homeHref =
    user?.role === 'TEACHER'
      ? '/teacher'
      : user?.role === 'PARENT'
        ? '/parent'
        : '/dashboard';

  const handleLogout = async () => {
    try {
      await logout();
      setMobileMenuOpen(false);
      router.push('/login');
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  const navLinks =
    user?.role === 'TEACHER'
      ? [
          { href: '/teacher', label: 'Teacher Hub' },
          { href: '/teacher/classes', label: 'My Classes' },
          { href: '/learn', label: 'Curriculum' },
          { href: '/puzzles', label: 'Puzzles' },
          { href: '/tournaments', label: 'Tournaments' },
        ]
      : user?.role === 'PARENT'
        ? [
            { href: '/parent', label: 'Family Hub' },
            { href: '/tournaments', label: 'Tournaments' },
          ]
        : [
            ...(user ? [{ href: '/dashboard', label: 'Dashboard' }] : []),
            { href: '/learn', label: 'Curriculum' },
            { href: '/puzzles', label: 'Puzzles' },
            { href: '/play', label: 'Play Chess' },
            { href: '/tournaments', label: 'Tournaments' },
          ];

  return (
    <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          {/* Brand Logo */}
          <Link href={user ? homeHref : '/'} className="flex items-center gap-3 group">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-brand-600 to-indigo-500 flex items-center justify-center text-white shadow-md shadow-brand-500/20 group-hover:scale-105 transition-transform">
              <Crown className="w-6 h-6 fill-current text-amber-300" />
            </div>
            <div>
              <span className="text-xl font-extrabold tracking-tight text-slate-900 group-hover:text-brand-600 transition-colors">
                Kids Chess<span className="text-brand-600"> Academy</span>
              </span>
              <p className="text-xs font-medium text-slate-500 hidden sm:block">
                Strategic Thinking &amp; Mastery
              </p>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-600">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="hover:text-brand-600 transition-colors"
              >
                {link.label}
              </Link>
            ))}
            {!user && (
              <>
                <a href="/#features" className="hover:text-brand-600 transition-colors">
                  Features
                </a>
                <a href="/#how-it-works" className="hover:text-brand-600 transition-colors">
                  How It Works
                </a>
              </>
            )}
          </nav>

          {/* Action CTAs */}
          <div className="hidden lg:flex items-center gap-3">
            {user ? (
              <>
                <Link
                  href={homeHref}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 shadow-md shadow-brand-500/20 transition-all"
                >
                  {user.role === 'TEACHER' ? (
                    <GraduationCap className="w-4 h-4" />
                  ) : user.role === 'PARENT' ? (
                    <Shield className="w-4 h-4" />
                  ) : (
                    <LayoutDashboard className="w-4 h-4" />
                  )}
                  <span>{String(profile?.displayName || user.username)}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold text-slate-600 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 border border-slate-200 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
                >
                  <User className="w-4 h-4 text-slate-500" />
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 shadow-md shadow-brand-500/25 transition-all transform active:scale-95"
                >
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  Join Academy
                </Link>
              </>
            )}
          </div>

          {/* Mobile hamburger */}
          <div className="flex md:hidden">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100"
              aria-label="Toggle navigation"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b border-slate-200 bg-white px-4 pt-2 pb-6 space-y-2">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded-lg text-base font-bold text-slate-700 hover:bg-brand-50 hover:text-brand-600"
            >
              {link.label}
            </Link>
          ))}

          <div className="pt-4 border-t border-slate-100 flex flex-col gap-2">
            {user ? (
              <>
                <Link
                  href={homeHref}
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full py-2.5 rounded-xl text-center text-sm font-bold text-white bg-brand-600"
                >
                  Open {user.role === 'TEACHER' ? 'Teacher Hub' : user.role === 'PARENT' ? 'Family Hub' : 'Dashboard'}
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full py-2.5 rounded-xl text-center text-sm font-bold text-rose-600 bg-rose-50 border border-rose-100"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full py-2.5 rounded-xl text-center text-sm font-semibold text-slate-700 bg-slate-100"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full py-2.5 rounded-xl text-center text-sm font-bold text-white bg-brand-600"
                >
                  Join Academy
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
