import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Maximize2,
  Minimize2,
  Minus,
  Settings,
  Square,
  X,
} from 'lucide-react';
import { isTauriDesktop, toggleDesktopFullscreen } from '../../lib/desktop';
import { useAppStore } from '../../store/useAppStore';

interface DesktopWindowPrefs {
  confirmOnClose: boolean;
  confirmOnMinimize: boolean;
}

const PREFS_STORAGE_KEY = 'rasoios_desktop_window_prefs';

function loadWindowPrefs(): DesktopWindowPrefs {
  if (typeof window === 'undefined') {
    return { confirmOnClose: true, confirmOnMinimize: false };
  }
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { confirmOnClose: true, confirmOnMinimize: false };
    const parsed = JSON.parse(raw) as Partial<DesktopWindowPrefs>;
    return {
      confirmOnClose: parsed.confirmOnClose ?? true,
      confirmOnMinimize: parsed.confirmOnMinimize ?? false,
    };
  } catch {
    return { confirmOnClose: true, confirmOnMinimize: false };
  }
}

function saveWindowPrefs(prefs: DesktopWindowPrefs) {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  }
}

export function DesktopTitlebar() {
  const [isMaximized, setIsMaximized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [prefs, setPrefs] = useState<DesktopWindowPrefs>(() => loadWindowPrefs());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<'close' | 'minimize' | null>(null);

  const socketConnected = useAppStore((s) => s.socketConnected);
  const isDesktop = isTauriDesktop();
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const prefsRef = useRef(prefs);
  const allowCloseOnceRef = useRef(false);

  useEffect(() => {
    prefsRef.current = prefs;
    saveWindowPrefs(prefs);
  }, [prefs]);

  useEffect(() => {
    if (!settingsOpen) return;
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

  if (!isDesktop || isFullscreen) {
    return null;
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
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      allowCloseOnceRef.current = true;
      await getCurrentWindow().close();
    } catch {
      allowCloseOnceRef.current = false;
    }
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
    } else {
      void executeClose();
    }
  };

  const handleToggleFullscreen = async () => {
    setSettingsOpen(false);
    const next = await toggleDesktopFullscreen();
    setIsFullscreen(next);
    document.documentElement.classList.toggle('rc-desktop-fullscreen', next);
  };

  return (
    <>
      <header
        data-tauri-drag-region
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          void handleToggleMaximize();
        }}
        className="fixed top-0 inset-x-0 z-[9999] h-9 flex items-center justify-between bg-[#F4F1EA]/95 dark:bg-[#0D1117]/95 backdrop-blur-md border-b border-stone-200/80 dark:border-stone-800/80 select-none"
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
            className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/80 dark:bg-stone-800/80 border border-stone-200/80 dark:border-stone-700/70 text-[10px] font-semibold tracking-wide text-stone-600 dark:text-stone-300 pointer-events-none"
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
            title="Window & Safety Settings"
            aria-label="Window & Safety Settings"
            className={`h-full px-2.5 inline-flex items-center justify-center transition-colors ${
              settingsOpen
                ? 'text-amber-700 dark:text-amber-400 bg-stone-200/70 dark:bg-stone-800/90'
                : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800/80'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>

          {settingsOpen && (
            <div className="absolute right-2 top-10 w-72 rounded-xl border border-stone-200 dark:border-stone-700/80 bg-white dark:bg-[#161B22] shadow-xl p-3.5 space-y-3 z-[10000]">
              <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-2">
                <div>
                  <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                    Window Controls
                  </div>
                  <div className="text-[10px] text-stone-500 dark:text-stone-400">
                    Safety prompts for desktop actions
                  </div>
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-stone-800 dark:text-stone-200">
                    Confirm before closing
                  </div>
                  <div className="text-[10px] text-stone-500 dark:text-stone-400">
                    Ask permission when clicking Close (✕)
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.confirmOnClose}
                  onChange={(e) =>
                    setPrefs((prev) => ({ ...prev, confirmOnClose: e.target.checked }))
                  }
                  className="h-4 w-4 accent-amber-600 rounded cursor-pointer shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-stone-800 dark:text-stone-200">
                    Confirm before minimizing
                  </div>
                  <div className="text-[10px] text-stone-500 dark:text-stone-400">
                    Ask permission when clicking Minimize (—)
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.confirmOnMinimize}
                  onChange={(e) =>
                    setPrefs((prev) => ({ ...prev, confirmOnMinimize: e.target.checked }))
                  }
                  className="h-4 w-4 accent-amber-600 rounded cursor-pointer shrink-0"
                />
              </label>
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
        <div className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 select-none">
          <div className="w-full max-w-sm rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] shadow-2xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                  {pendingAction === 'close'
                    ? 'Close RestoCraft Desktop?'
                    : 'Minimize RestoCraft Window?'}
                </h3>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {pendingAction === 'close'
                    ? 'Closing the app will stop live order alerts and kitchen soundbox chimes on this terminal.'
                    : 'The RestoCraft window will be minimized to the Windows taskbar.'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-3.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors"
              >
                Cancel
              </button>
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
                className={`px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors ${
                  pendingAction === 'close'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-amber-700 hover:bg-amber-800'
                }`}
              >
                {pendingAction === 'close' ? 'Allow & Close' : 'Allow & Minimize'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
