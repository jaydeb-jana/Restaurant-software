import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Globe, Moon, Sun } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { ShopSubdomainStudio } from '../components/subdomain/ShopSubdomainStudio';
import { RestoCraftLogo } from '../components/brand/RestoCraftBrand';

export function ShopSubdomainCreatorView() {
  const { theme, toggleTheme, firebaseUser } = useAppStore();
  const isSignedIn = Boolean(firebaseUser && firebaseUser.role !== 'customer');

  return (
    <div className="min-h-screen bg-[#F8F7F4] dark:bg-[#0F1419] text-stone-900 dark:text-stone-100">
      {/* Matching Main Site Header */}
      <header className="sticky top-0 z-30 bg-[#F8F7F4]/95 dark:bg-[#0F1419]/95 backdrop-blur-sm border-b border-stone-200 dark:border-stone-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Back to Home</span>
            </Link>
            <span className="text-stone-300 dark:text-stone-700">|</span>
            <Link
              to="/"
              aria-label="RestoCraft Home"
              className="inline-flex items-center shrink-0"
            >
              <RestoCraftLogo variant="horizontal" size="sm" />
            </Link>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="p-2 rounded-lg text-stone-600 dark:text-stone-300 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            {isSignedIn ? (
              <Link
                to="/dashboard"
                className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
              >
                Open Workspace
              </Link>
            ) : (
              <Link
                to="/login"
                className="px-3.5 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-xs sm:text-sm font-semibold text-stone-800 dark:text-stone-100 hover:bg-white dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
              >
                Owner Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
        <div className="max-w-2xl space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
            <Globe className="w-3.5 h-3.5" />
            <span>Website Subdomain &amp; QR</span>
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-stone-900 dark:text-stone-50">
            Launch your restaurant website subdomain in seconds.
          </h1>
          <p className="text-sm sm:text-base text-stone-600 dark:text-stone-300 leading-relaxed">
            Claim your dedicated address on{' '}
            <span className="font-mono-num font-semibold">arventaventures.online</span>, add your
            restaurant details, and download a print-ready scannable QR code that opens directly on
            any mobile camera.
          </p>
        </div>

        <ShopSubdomainStudio mode="public" />
      </main>
    </div>
  );
}
