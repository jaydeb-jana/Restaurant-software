import { useEffect, useState } from 'react';
import { Maximize2, Minimize2, Minus, Square, Copy, X } from 'lucide-react';
import { isTauriDesktop, toggleDesktopFullscreen } from '../../lib/desktop';
import { useAppStore } from '../../store/useAppStore';

export function DesktopTitlebar() {
  const [isMaximized, setIsMaximized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const socketConnected = useAppStore((s) => s.socketConnected);
  const isDesktop = isTauriDesktop();

  useEffect(() => {
    if (!isDesktop) return;
    let unlistenResize: (() => void) | undefined;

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
      })
      .catch(() => {
        // ignore
      });

    return () => {
      unlistenResize?.();
      document.documentElement.classList.remove('rc-desktop-fullscreen');
    };
  }, [isDesktop]);

  if (!isDesktop || isFullscreen) {
    return null;
  }

  const handleMinimize = async () => {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().minimize();
    } catch {
      // ignore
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

  const handleClose = async () => {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().close();
    } catch {
      // ignore
    }
  };

  const handleToggleFullscreen = async () => {
    const next = await toggleDesktopFullscreen();
    setIsFullscreen(next);
    document.documentElement.classList.toggle('rc-desktop-fullscreen', next);
  };

  return (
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
              socketConnected ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.7)]' : 'bg-amber-500'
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

      {/* Right: Bespoke Window Controls */}
      <div className="flex items-center h-full shrink-0">
        <button
          type="button"
          onClick={() => void handleToggleFullscreen()}
          title="Fullscreen POS (F11)"
          aria-label="Toggle Fullscreen"
          className="h-full px-3 inline-flex items-center justify-center text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800/80 transition-colors"
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => void handleMinimize()}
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
          onClick={() => void handleClose()}
          title="Close"
          aria-label="Close window"
          className="h-full w-11 inline-flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-[#E81123] hover:text-white transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
