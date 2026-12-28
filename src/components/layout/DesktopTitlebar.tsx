import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Copy,
  Maximize2,
  Minimize2,
  Minus,
  Power,
  Settings,
  Square,
  X,
  Zap,
} from 'lucide-react';
import {
  exitDesktopApp,
  getDesktopAutostart,
  hideDesktopToTray,
  isTauriDesktop,
  loadDesktopWindowPrefs,
  saveDesktopWindowPrefs,
  setDesktopAutostart,
  setDesktopHighPerformance,
  toggleDesktopFullscreen,
  type DesktopWindowPrefs,
} from '../../lib/desktop';
import { useAppStore } from '../../store/useAppStore';

function SwitchPill({
  checked,
  onToggle,
  title,
  subtitle,
}: {
  checked: boolean;
  onToggle: () => void;
  title: string;
  subtitle: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className="w-full flex items-center justify-between gap-3 text-left rounded-xl p-2 -mx-2 hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors cursor-pointer"
    >
      <div className="min-w-0">
        <div className="text-xs font-semibold text-stone-800 dark:text-stone-200">{title}</div>
        <div className="text-[10.5px] text-stone-500 dark:text-stone-400 leading-snug">
          {subtitle}
        </div>
      </div>
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-amber-600 dark:bg-amber-500' : 'bg-stone-200 dark:bg-stone-700'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-4.5' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  );
}

export function DesktopTitlebar() {
  const [isMaximized, setIsMaximized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [prefs, setPrefs] = useState<DesktopWindowPrefs>(() => loadDesktopWindowPrefs());
  const [autostart, setAutostart] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<'close' | 'minimize' | null>(null);

  const socketConnected = useAppStore((s) => s.socketConnected);
  const isDesktop = isTauriDesktop();
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const prefsRef = useRef(prefs);
  const allowCloseOnceRef = useRef(false);

  const updatePrefs = (updater: (prev: DesktopWindowPrefs) => DesktopWindowPrefs) => {
    setPrefs((prev) => {
      const next = updater(prev);
      prefsRef.current = next;
      saveDesktopWindowPrefs(next);
      return next;
    });
  };

  useEffect(() => {
    if (!isDesktop) return;
    void getDesktopAutostart().then(setAutostart);

    const onPrefsSync = (e: Event) => {
      const next = (e as CustomEvent<DesktopWindowPrefs>).detail;
      if (next) {
        prefsRef.current = next;
        setPrefs(next);
      }
    };
    window.addEventListener('rasoios:desktop-prefs-changed', onPrefsSync);
    return () => window.removeEventListener('rasoios:desktop-prefs-changed', onPrefsSync);
  }, [isDesktop]);

  useEffect(() => {
    if (!settingsOpen) return;
    void getDesktopAutostart().then(setAutostart);
    const onPointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [settingsOpen]);

  useEffect(() => {
    if (!isDesktop) return;
    let unlistenResize: (() => void) | undefined;
    let unlistenClose: (() => void) | undefined;

    const syncWindowState = async () => {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        const win = getCurrentWindow();
        const [max, full] = await Promise.all([win.isMaximized(), win.isFullscreen()]);
        setIsMaximized(max);
        setIsFullscreen(full);
        document.documentElement.classList.toggle('rc-desktop-fullscreen', full);
      } catch {
        // ignore in restricted environments
      }
    };

    void syncWindowState();

    void import('@tauri-apps/api/window')
      .then(async ({ getCurrentWindow }) => {
        const win = getCurrentWindow();
        unlistenResize = await win.onResized(() => {
          void syncWindowState();
        });
        unlistenClose = await win.onCloseRequested((event) => {
          if (allowCloseOnceRef.current) {
            allowCloseOnceRef.current = false;
            return;
          }
          if (prefsRef.current.confirmOnClose) {
            event.preventDefault();
            setPendingAction('close');
          } else if (prefsRef.current.backgroundSyncTray) {
            event.preventDefault();
            void hideDesktopToTray();
          }
        });
      })
      .catch(() => {
        // ignore
      });

    return () => {
      unlistenResize?.();
      unlistenClose?.();
      document.documentElement.classList.remove('rc-desktop-fullscreen');
    };
  }, [isDesktop]);

  useEffect(() => {
    if (!isDesktop || !isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pendingAction) {
        void toggleDesktopFullscreen().then((next) => {
          setIsFullscreen(next);
          document.documentElement.classList.toggle('rc-desktop-fullscreen', next);
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDesktop, isFullscreen, pendingAction]);

  if (!isDesktop) {
    return null;
  }

  const handleToggleFullscreen = async () => {
    setSettingsOpen(false);
    const next = await toggleDesktopFullscreen();
    setIsFullscreen(next);
    document.documentElement.classList.toggle('rc-desktop-fullscreen', next);
  };

  if (isFullscreen) {
    return (
      <div className="fixed top-2.5 right-3 z-[9999] flex items-center gap-1.5 select-none">
        <button
          type="button"
          onClick={() => void handleToggleFullscreen()}
          title="Exit Fullscreen (Esc or F11)"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stone-900/90 dark:bg-stone-800/95 hover:bg-stone-900 text-white text-[11px] font-semibold shadow-lg border border-white/15 transition-colors cursor-pointer"
        >
          <Minimize2 className="w-3.5 h-3.5" />
          <span>Exit Fullscreen (Esc)</span>
        </button>
      </div>
    );
  }

  const executeMinimize = async () => {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().minimize();
    } catch {
      // ignore
    }
  };

  const executeClose = async () => {
    allowCloseOnceRef.current = true;
    await exitDesktopApp();
  };

  const handleMinimizeClick = () => {
    setSettingsOpen(false);
    if (prefs.confirmOnMinimize) {
      setPendingAction('minimize');
    } else {
      void executeMinimize();
    }
  };

  const handleToggleMaximize = async () => {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const win = getCurrentWindow();
      await win.toggleMaximize();
      setIsMaximized(await win.isMaximized());
    } catch {
      // ignore
    }
  };

  const handleCloseClick = () => {
    setSettingsOpen(false);
    if (prefs.confirmOnClose) {
      setPendingAction('close');
    } else if (prefs.backgroundSyncTray) {
      void hideDesktopToTray();
    } else {
      void executeClose();
    }
  };

  const handleToggleAutostart = async () => {
    const next = await setDesktopAutostart(!autostart);
    setAutostart(next);
  };

  const handleToggleHighPerformance = async () => {
    const nextVal = !prefs.highPerformanceMode;
    updatePrefs((prev) => ({ ...prev, highPerformanceMode: nextVal }));
    await setDesktopHighPerformance(nextVal);
  };

  return (
    <>
      <header
        data-tauri-drag-region
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          void handleToggleMaximize();
        }}
        className="fixed top-0 inset-x-0 z-[9999] h-9 flex items-center justify-between bg-[#F4F1EA] dark:bg-[#0D1117] border-b border-stone-200/80 dark:border-stone-800/80 select-none"
      >
        {/* Left: Brand Mark & Live Desktop Pill */}
        <div data-tauri-drag-region className="flex items-center gap-2.5 pl-3 min-w-0">
          <div
            data-tauri-drag-region
            className="w-5 h-5 rounded-md bg-white dark:bg-stone-900 border border-stone-200/90 dark:border-stone-700/80 shadow-xs p-0.5 flex items-center justify-center shrink-0"
          >
            <img
              src="/assets/aistudio/file_000000001ae48208871448b294b2d1f3_e81cf945.png"
              alt="RestoCraft"
              className="w-full h-full object-contain pointer-events-none"
            />
          </div>
          <span
            data-tauri-drag-region
            className="font-display text-[13px] font-extrabold tracking-tight text-stone-900 dark:text-stone-100 pointer-events-none"
          >
            Resto
            <span className="bg-gradient-to-r from-amber-500 to-orange-600 bg-clip-text text-transparent">
              Craft
            </span>
          </span>
          <span
            data-tauri-drag-region
            className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white dark:bg-stone-800 border border-stone-200/80 dark:border-stone-700/70 text-[10px] font-semibold tracking-wide text-stone-600 dark:text-stone-300 pointer-events-none"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                socketConnected
                  ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.7)]'
                  : 'bg-amber-500'
              }`}
            />
            <span>{socketConnected ? 'Live POS' : 'Desktop'}</span>
          </span>
        </div>

        {/* Center: Draggable Workspace Title */}
        <div
          data-tauri-drag-region
          className="hidden md:flex items-center justify-center flex-1 h-full px-4 pointer-events-none"
        >
          <span className="text-[11px] font-medium tracking-[0.04em] text-stone-400 dark:text-stone-500 truncate">
            Restaurant Automation &amp; Management
          </span>
        </div>

        {/* Right: Settings, Fullscreen & Window Controls */}
        <div className="flex items-center h-full shrink-0 relative" ref={popoverRef}>
          <button
            type="button"
            onClick={() => setSettingsOpen((prev) => !prev)}
            title="Desktop Safety, Autostart & Performance Settings"
            aria-label="Desktop Settings"
            className={`h-full px-2.5 inline-flex items-center justify-center transition-colors ${
              settingsOpen
                ? 'text-amber-700 dark:text-amber-400 bg-stone-200/70 dark:bg-stone-800/90'
                : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800/80'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>

          {settingsOpen && (
            <div className="absolute right-2 top-10 w-80 rounded-2xl border border-stone-200/90 dark:border-stone-700/80 bg-white dark:bg-[#161B22] shadow-[0_18px_48px_-12px_rgba(15,23,42,0.22)] overflow-hidden z-[10000]">
              <div className="px-4 py-3 border-b border-stone-100 dark:border-stone-800/90 bg-stone-50/70 dark:bg-stone-900/50 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold tracking-tight text-stone-900 dark:text-stone-100">
                    Desktop Controls &amp; Boost
                  </div>
                  <div className="text-[10.5px] text-stone-500 dark:text-stone-400">
                    Startup, background sync &amp; safety
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-amber-100/80 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-[9.5px] font-semibold">
                  POS Guard
                </span>
              </div>

              <div className="p-3.5 space-y-1.5">
                <SwitchPill
                  checked={autostart}
                  onToggle={() => void handleToggleAutostart()}
                  title="Launch on Windows startup"
                  subtitle="Open RestoCraft automatically when PC turns on"
                />
                <SwitchPill
                  checked={prefs.backgroundSyncTray}
                  onToggle={() =>
                    updatePrefs((prev) => ({
                      ...prev,
                      backgroundSyncTray: !prev.backgroundSyncTray,
                    }))
                  }
                  title="Background sync & notifications"
                  subtitle="Keep live orders & alerts running in system tray"
                />
                <SwitchPill
                  checked={prefs.highPerformanceMode}
                  onToggle={() => void handleToggleHighPerformance()}
                  title="High Performance Mode"
                  subtitle="Prioritize CPU & GPU for smooth lag-free POS"
                />

                <div className="border-t border-stone-100 dark:border-stone-800 my-1.5 pt-1.5 space-y-1">
                  <SwitchPill
                    checked={prefs.confirmOnClose}
                    onToggle={() =>
                      updatePrefs((prev) => ({
                        ...prev,
                        confirmOnClose: !prev.confirmOnClose,
                      }))
                    }
                    title="Confirm before closing"
                    subtitle="Ask permission when clicking Close (✕)"
                  />
                  <SwitchPill
                    checked={prefs.confirmOnMinimize}
                    onToggle={() =>
                      updatePrefs((prev) => ({
                        ...prev,
                        confirmOnMinimize: !prev.confirmOnMinimize,
                      }))
                    }
                    title="Confirm before minimizing"
                    subtitle="Ask permission when clicking Minimize (—)"
                  />
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            title="Fullscreen POS (F11)"
            aria-label="Toggle Fullscreen"
            className="h-full px-3 inline-flex items-center justify-center text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800/80 transition-colors"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleMinimizeClick}
            title="Minimize"
            aria-label="Minimize window"
            className="h-full w-11 inline-flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800/80 transition-colors"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void handleToggleMaximize()}
            title={isMaximized ? 'Restore' : 'Maximize'}
            aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
            className="h-full w-11 inline-flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800/80 transition-colors"
          >
            {isMaximized ? <Copy className="w-3 h-3" /> : <Square className="w-3 h-3" />}
          </button>

          <button
            type="button"
            onClick={handleCloseClick}
            title="Close"
            aria-label="Close window"
            className="h-full w-11 inline-flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-[#E81123] hover:text-white transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Permission Modal for Close / Minimize */}
      {pendingAction && (
        <div
          onClick={() => setPendingAction(null)}
          className="fixed inset-0 z-[10001] flex items-center justify-center bg-stone-950/50 p-4 select-none"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] rounded-2xl border border-stone-200/90 dark:border-stone-700/80 bg-white dark:bg-[#161B22] shadow-[0_24px_60px_-15px_rgba(15,23,42,0.35)] overflow-hidden"
          >
            <div className="p-5 flex items-start gap-3.5">
              <div
                className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${
                  pendingAction === 'close'
                    ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200/80 dark:border-rose-800/60 text-rose-600 dark:text-rose-400'
                    : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-800/60 text-amber-700 dark:text-amber-400'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5 min-w-0">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500">
                  RestoCraft Desktop
                </div>
                <h3 className="font-display text-[15px] font-bold text-stone-900 dark:text-stone-100 leading-snug">
                  {pendingAction === 'close'
                    ? 'Close RestoCraft Desktop?'
                    : 'Minimize RestoCraft Window?'}
                </h3>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {pendingAction === 'close'
                    ? prefs.backgroundSyncTray
                      ? 'Hide to System Tray to keep live order alerts & notifications running, or quit completely.'
                      : 'Closing the app will pause live order alerts and kitchen soundbox chimes on this terminal.'
                    : 'The RestoCraft window will be minimized to the Windows taskbar.'}
                </p>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-stone-50/90 dark:bg-stone-900/60 border-t border-stone-100 dark:border-stone-800/90 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              {pendingAction === 'close' && prefs.backgroundSyncTray && (
                <button
                  type="button"
                  onClick={() => {
                    setPendingAction(null);
                    void hideDesktopToTray();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-xs font-semibold text-white shadow-sm transition-colors cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>Run in Background</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const action = pendingAction;
                  setPendingAction(null);
                  if (action === 'close') {
                    void executeClose();
                  } else {
                    void executeMinimize();
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-sm transition-colors cursor-pointer ${
                  pendingAction === 'close'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-amber-700 hover:bg-amber-800'
                }`}
              >
                {pendingAction === 'close' ? (
                  <>
                    <Power className="w-3.5 h-3.5" />
                    <span>Quit App</span>
                  </>
                ) : (
                  <span>Allow &amp; Minimize</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
