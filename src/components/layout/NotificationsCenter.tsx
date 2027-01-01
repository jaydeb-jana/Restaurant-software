import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bell, ChevronRight, Clock, Settings, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NOTIFICATION_CATEGORY_OPTIONS,
  SWIPE_DELETE_THRESHOLD_PX,
  evaluateNotificationSwipe,
  formatNotificationTimestamp,
  getNotificationCategoryLabel,
  normalizeNotificationPreferences,
  type NotificationCategoryKey,
  type NotificationPreferencesMap,
  type SwipeAxis,
} from '../../lib/notifications-helpers';
import { useAppStore } from '../../store/useAppStore';
import { ModalDialog } from '../ui/Primitives';
import type { AppNotification } from '../../types/restaurant';

interface SwipeableNotificationRowProps {
  notification: AppNotification;
  deleting: boolean;
  onSelect: (notification: AppNotification) => void;
  onSwipeDelete: (notification: AppNotification) => void;
}

function SwipeableNotificationRow({
  notification,
  deleting,
  onSelect,
  onSwipeDelete,
}: SwipeableNotificationRowProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [exitingDirection, setExitingDirection] = useState<'left' | 'right' | null>(null);

  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number; time: number; pointerId: number } | null>(
    null
  );
  const touchStartRef = useRef<{ x: number; y: number; time: number; identifier: number } | null>(
    null
  );
  const axisRef = useRef<SwipeAxis>(null);
  const didSwipeRef = useRef(false);
  const lastDxRef = useRef(0);
  const suppressClickUntilRef = useRef(0);

  const deletingRef = useRef(deleting);
  deletingRef.current = deleting;
  const exitingRef = useRef(exitingDirection);
  exitingRef.current = exitingDirection;
  const notificationRef = useRef(notification);
  notificationRef.current = notification;
  const onSwipeDeleteRef = useRef(onSwipeDelete);
  onSwipeDeleteRef.current = onSwipeDelete;

  function resetSwipe() {
    pointerStartRef.current = null;
    touchStartRef.current = null;
    axisRef.current = null;
    lastDxRef.current = 0;
    setIsDragging(false);
    setOffsetX(0);
  }

  function triggerSwipeExit(direction: 'left' | 'right') {
    pointerStartRef.current = null;
    touchStartRef.current = null;
    axisRef.current = null;
    lastDxRef.current = 0;
    suppressClickUntilRef.current = Date.now() + 450;
    setIsDragging(false);
    setExitingDirection(direction);
    window.setTimeout(() => {
      onSwipeDeleteRef.current(notificationRef.current);
    }, 150);
  }

  // Native non-passive touch listeners so Android Chrome & iOS Safari never hijack horizontal swipes
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;

    const findTouch = (list: TouchList, id: number): Touch | null => {
      for (let i = 0; i < list.length; i += 1) {
        if (list[i].identifier === id) return list[i];
      }
      return list.length > 0 ? list[0] : null;
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (deletingRef.current || exitingRef.current || e.touches.length !== 1) return;
      const t = e.touches[0];
      touchStartRef.current = {
        x: t.clientX,
        y: t.clientY,
        time: performance.now(),
        identifier: t.identifier,
      };
      axisRef.current = null;
      didSwipeRef.current = false;
      lastDxRef.current = 0;
    };

    const handleTouchMove = (e: TouchEvent) => {
      const start = touchStartRef.current;
      if (!start) return;
      const t = findTouch(e.touches, start.identifier);
      if (!t) return;

      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      const evalResult = evaluateNotificationSwipe(
        dx,
        dy,
        axisRef.current,
        performance.now() - start.time
      );
      axisRef.current = evalResult.axis;

      if (evalResult.axis === 'y') {
        resetSwipe();
        return;
      }

      if (evalResult.axis === 'x') {
        if (e.cancelable) {
          e.preventDefault();
        }
        if (!didSwipeRef.current) {
          didSwipeRef.current = true;
          setIsDragging(true);
        }
        lastDxRef.current = evalResult.clampedDx;
        setOffsetX(evalResult.clampedDx);
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      const start = touchStartRef.current;
      if (!start) return;
      const t = findTouch(e.changedTouches, start.identifier);
      const dx = t ? t.clientX - start.x : lastDxRef.current;
      const dy = t ? t.clientY - start.y : 0;
      const elapsedMs = performance.now() - start.time;
      const finalEval = evaluateNotificationSwipe(dx, dy, axisRef.current, elapsedMs);

      if (didSwipeRef.current) {
        suppressClickUntilRef.current = Date.now() + 450;
      }

      if (finalEval.willDelete && finalEval.direction) {
        triggerSwipeExit(finalEval.direction);
        return;
      }

      resetSwipe();
    };

    const handleTouchCancel = () => {
      if (!touchStartRef.current) return;
      if (didSwipeRef.current) {
        suppressClickUntilRef.current = Date.now() + 450;
      }
      if (Math.abs(lastDxRef.current) >= SWIPE_DELETE_THRESHOLD_PX) {
        triggerSwipeExit(lastDxRef.current < 0 ? 'left' : 'right');
        return;
      }
      resetSwipe();
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', handleTouchCancel, { passive: true });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, []);

  // Mouse / pen drag support on desktop (touch is handled natively above)
  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch') return;
    if (deleting || exitingDirection) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
      pointerId: e.pointerId,
    };
    axisRef.current = null;
    didSwipeRef.current = false;
    lastDxRef.current = 0;
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch') return;
    const start = pointerStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const evalResult = evaluateNotificationSwipe(
      dx,
      dy,
      axisRef.current,
      performance.now() - start.time
    );
    axisRef.current = evalResult.axis;

    if (evalResult.axis === 'y') {
      resetSwipe();
      return;
    }

    if (evalResult.axis === 'x') {
      if (!didSwipeRef.current) {
        didSwipeRef.current = true;
        setIsDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore if capture is unavailable
        }
      }
      lastDxRef.current = evalResult.clampedDx;
      setOffsetX(evalResult.clampedDx);
    }
  }

  function handlePointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch') return;
    const start = pointerStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const finalEval = evaluateNotificationSwipe(
      dx,
      dy,
      axisRef.current,
      performance.now() - start.time
    );

    if (didSwipeRef.current) {
      suppressClickUntilRef.current = Date.now() + 450;
    }

    if (finalEval.willDelete && finalEval.direction) {
      triggerSwipeExit(finalEval.direction);
      return;
    }

    resetSwipe();
  }

  function handlePointerCancel(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch') return;
    if (Math.abs(lastDxRef.current) >= SWIPE_DELETE_THRESHOLD_PX) {
      triggerSwipeExit(lastDxRef.current < 0 ? 'left' : 'right');
      return;
    }
    resetSwipe();
  }

  function handleClick() {
    if (
      didSwipeRef.current ||
      Date.now() < suppressClickUntilRef.current ||
      exitingDirection ||
      deleting
    ) {
      didSwipeRef.current = false;
      return;
    }
    onSelect(notification);
  }

  const isSwipingVisual = Math.abs(offsetX) > 2 || Boolean(exitingDirection);
  const swipeDirection = offsetX < -4 ? 'left' : offsetX > 4 ? 'right' : null;
  const transformValue =
    exitingDirection === 'left'
      ? 'translateX(-105%)'
      : exitingDirection === 'right'
        ? 'translateX(105%)'
        : `translateX(${offsetX}px)`;

  const categoryLabel = getNotificationCategoryLabel(notification.type);
  const timeLabel = formatNotificationTimestamp(notification.createdAt);

  return (
    <div
      data-testid={`notification-item-${notification.id}`}
      className={`relative overflow-hidden select-none ${
        isSwipingVisual ? 'bg-red-600 dark:bg-red-700' : 'bg-white dark:bg-[#181F26]'
      }`}
    >
      {/* Revealed Red Delete Backdrop for Both Left & Right Swipe */}
      {isSwipingVisual && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 px-4 flex items-center text-white text-xs font-semibold pointer-events-none ${
            swipeDirection === 'right'
              ? 'justify-start'
              : swipeDirection === 'left'
                ? 'justify-end'
                : 'justify-between opacity-0'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>Delete</span>
          </span>
        </div>
      )}

      {/* Foreground Swipeable Notification Card */}
      <div
        ref={surfaceRef}
        role="button"
        tabIndex={0}
        data-testid={`notification-swipe-surface-${notification.id}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerCancel}
        onClick={handleClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(notification);
          }
        }}
        style={{
          transform: transformValue,
          opacity: exitingDirection ? 0 : 1,
          transition: isDragging
            ? 'none'
            : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1), opacity 150ms ease',
        }}
        className={`relative touch-pan-y w-full text-left px-4 py-3.5 cursor-pointer bg-white dark:bg-[#181F26] hover:bg-stone-50 dark:hover:bg-stone-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-700 ${
          !notification.isRead ? 'bg-amber-50/45 dark:bg-amber-950/20' : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-stone-500 dark:text-stone-400">
              <span className="font-semibold text-amber-800 dark:text-amber-400">
                {categoryLabel}
              </span>
              {timeLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{timeLabel}</span>
                </>
              )}
            </div>
            <div className="text-[13px] font-semibold text-stone-900 dark:text-stone-100 leading-snug break-words">
              {notification.title}
            </div>
            <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed line-clamp-2 break-words">
              {notification.message}
            </p>
          </div>
          <ChevronRight
            aria-hidden="true"
            className="w-4 h-4 text-stone-400 dark:text-stone-500 shrink-0 mt-1"
          />
        </div>
      </div>
    </div>
  );
}

export function NotificationsCenter({
  tenantId,
  unreadCount,
  open,
  onOpenChange,
}: {
  tenantId?: number;
  unreadCount: number;
  open: boolean;
  onOpenChange: (next: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const [selectedNotification, setSelectedNotification] = useState<AppNotification | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deletingIds, setDeletingIds] = useState<Set<number>>(new Set());
  const containerRef = useRef<HTMLDivElement | null>(null);

  const { data: notificationsList = [], isLoading } = useQuery<AppNotification[]>({
    queryKey: ['notifications', tenantId],
    queryFn: () => apiFetch('/api/notifications'),
    enabled: open && Boolean(tenantId),
  });

  const { data: prefsData, isLoading: prefsLoading } = useQuery<{
    preferences: NotificationPreferencesMap;
  }>({
    queryKey: ['notification-preferences', tenantId],
    queryFn: () => apiFetch('/api/notifications/preferences'),
    enabled: open && Boolean(tenantId),
  });

  const preferences = normalizeNotificationPreferences(
    prefsData?.preferences ?? DEFAULT_NOTIFICATION_PREFERENCES
  );
  const enabledCount = NOTIFICATION_CATEGORY_OPTIONS.filter(
    (opt) => preferences[opt.key] !== false
  ).length;

  const updatePrefsMutation = useMutation({
    mutationFn: (nextPrefs: NotificationPreferencesMap) =>
      apiFetch<{ ok: boolean; preferences: NotificationPreferencesMap }>(
        '/api/notifications/preferences',
        {
          method: 'PATCH',
          body: JSON.stringify({ preferences: nextPrefs }),
        }
      ),
    onMutate: async (nextPrefs) => {
      await queryClient.cancelQueries({ queryKey: ['notification-preferences', tenantId] });
      const prev = queryClient.getQueryData<{ preferences: NotificationPreferencesMap }>([
        'notification-preferences',
        tenantId,
      ]);
      queryClient.setQueryData(['notification-preferences', tenantId], {
        preferences: nextPrefs,
      });
      return { prev };
    },
    onError: (err: Error, _vars, context) => {
      if (context?.prev) {
        queryClient.setQueryData(['notification-preferences', tenantId], context.prev);
      }
      addToast({
        type: 'error',
        title: 'Could not save notification settings',
        description: err.message,
      });
    },
    onSuccess: (res) => {
      queryClient.setQueryData(['notification-preferences', tenantId], {
        preferences: normalizeNotificationPreferences(res.preferences),
      });
      queryClient.invalidateQueries({ queryKey: ['notifications', tenantId] });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
    },
  });

  function toggleCategory(key: NotificationCategoryKey) {
    const nextPrefs: NotificationPreferencesMap = {
      ...preferences,
      [key]: !preferences[key],
    };
    updatePrefsMutation.mutate(nextPrefs);
  }

  function setAllCategories(value: boolean) {
    const nextPrefs: NotificationPreferencesMap = { ...DEFAULT_NOTIFICATION_PREFERENCES };
    for (const opt of NOTIFICATION_CATEGORY_OPTIONS) {
      nextPrefs[opt.key] = value;
    }
    updatePrefsMutation.mutate(nextPrefs);
  }

  useEffect(() => {
    if (!open) {
      setSettingsOpen(false);
    }
  }, [open]);

  // Close panel on Escape or outside click ONLY when single-notification detail modal is NOT open
  useEffect(() => {
    if (!open || selectedNotification) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onOpenChange(false);
    }
    function handleMouseDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onOpenChange(false);
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [open, selectedNotification, onOpenChange]);

  async function markAllReadSilently() {
    if (!tenantId) return;
    // Optimistically clear unread badge immediately when bell is clicked
    queryClient.setQueriesData<Record<string, unknown>>(
      { queryKey: ['bootstrap'] },
      (prev) => (prev ? { ...prev, unreadNotificationsCount: 0 } : prev)
    );
    queryClient.setQueryData<AppNotification[]>(['notifications', tenantId], (prev) =>
      prev ? prev.map((item) => ({ ...item, isRead: true })) : prev
    );
    try {
      await apiFetch('/api/notifications/mark-all-read', { method: 'POST' });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      queryClient.invalidateQueries({ queryKey: ['notifications', tenantId] });
    } catch {
      // ignore transient errors; next bootstrap refresh syncs state
    }
  }

  function handleBellClick() {
    const nextOpen = !open;
    onOpenChange(nextOpen);
    if (nextOpen) {
      // Automatically mark all notifications as read the instant the bell is opened
      void markAllReadSilently();
    }
  }

  async function handleDeleteNotification(notification: AppNotification) {
    if (deletingIds.has(notification.id)) return;
    setDeletingIds((prev) => new Set(prev).add(notification.id));

    const previousList = queryClient.getQueryData<AppNotification[]>(['notifications', tenantId]);
    queryClient.setQueryData<AppNotification[]>(['notifications', tenantId], (prev) =>
      (prev || []).filter((item) => item.id !== notification.id)
    );
    if (selectedNotification?.id === notification.id) {
      setSelectedNotification(null);
    }

    try {
      await apiFetch(`/api/notifications/${notification.id}`, { method: 'DELETE' });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      addToast({ type: 'info', title: 'Notification deleted' });
    } catch (err: unknown) {
      if (previousList) {
        queryClient.setQueryData(['notifications', tenantId], previousList);
      }
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Failed to delete notification',
      });
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(notification.id);
        return next;
      });
    }
  }

  function handleSelectNotification(notification: AppNotification) {
    // Keep the notifications window open underneath so closing the single detail modal returns to the list
    setSelectedNotification(notification);
  }

  return (
    <>
      <div ref={containerRef} className="relative">
        <button
          type="button"
          data-testid="header-notifications-btn"
          onClick={handleBellClick}
          aria-label="Notifications"
          aria-expanded={open}
          className="p-2 rounded-lg text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors relative"
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span
              data-testid="notifications-unread-badge"
              className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-700 text-white text-[10px] font-mono-num font-semibold flex items-center justify-center"
            >
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <>
            {/* Mobile Backdrop portaled to body so header backdrop-blur never clips it */}
            {typeof document !== 'undefined' &&
              createPortal(
                <div
                  aria-hidden="true"
                  onClick={() => onOpenChange(false)}
                  className="fixed inset-0 top-14 bg-stone-950/35 z-[25] sm:hidden"
                />,
                document.body
              )}

            {/* Responsive Panel: Full-width inset on mobile (zero clipping), anchored right on desktop */}
            <div
              data-testid="notifications-panel"
              role="dialog"
              aria-label="Notifications"
              className="fixed inset-x-3 top-[62px] sm:inset-x-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-[400px] max-h-[calc(100dvh-144px)] sm:max-h-[480px] flex flex-col bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl shadow-2xl z-50 overflow-hidden"
            >
              {/* Clean Header — Notifications list or Notification Settings */}
              <div className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2 shrink-0">
                {settingsOpen ? (
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(false)}
                      aria-label="Back to notifications"
                      className="w-7 h-7 -ml-1 rounded-lg flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors shrink-0"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-stone-900 dark:text-stone-100 leading-tight">
                        Notification Settings
                      </div>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        {enabledCount} of {NOTIFICATION_CATEGORY_OPTIONS.length} types enabled
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-stone-900 dark:text-stone-100">
                        Notifications
                      </span>
                      <span className="font-mono-num tabular-nums text-xs font-semibold text-stone-500 dark:text-stone-400">
                        {notificationsList.length}
                      </span>
                    </div>
                    {notificationsList.length > 0 && (
                      <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                        Tap to open · Swipe left or right to delete
                      </p>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-1 shrink-0">
                  {!settingsOpen && (
                    <button
                      type="button"
                      data-testid="notifications-settings-btn"
                      onClick={() => setSettingsOpen(true)}
                      aria-label="Notification settings"
                      title="Notification settings"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors shrink-0"
                    >
                      <Settings className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenChange(false)}
                    aria-label="Close notifications"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Body: Settings View OR Scrollable Notification List */}
              {settingsOpen ? (
                <div
                  data-testid="notifications-settings-view"
                  className="flex-1 overflow-y-auto flex flex-col"
                >
                  <div className="px-4 py-2.5 bg-stone-50/70 dark:bg-stone-900/40 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-stone-500 dark:text-stone-400 font-medium">
                      Choose which alerts appear here
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={updatePrefsMutation.isPending}
                        onClick={() => setAllCategories(true)}
                        className="font-semibold text-amber-700 dark:text-amber-400 hover:underline disabled:opacity-50"
                      >
                        All On
                      </button>
                      <span className="text-stone-300 dark:text-stone-700">|</span>
                      <button
                        type="button"
                        disabled={updatePrefsMutation.isPending}
                        onClick={() => setAllCategories(false)}
                        className="font-semibold text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200 hover:underline disabled:opacity-50"
                      >
                        Mute All
                      </button>
                    </div>
                  </div>

                  {prefsLoading && !prefsData ? (
                    <div className="p-6 text-center text-xs text-stone-500 dark:text-stone-400">
                      Loading settings...
                    </div>
                  ) : (
                    <div className="divide-y divide-stone-100 dark:divide-stone-800">
                      {NOTIFICATION_CATEGORY_OPTIONS.map((opt) => {
                        const enabled = preferences[opt.key] !== false;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            role="switch"
                            aria-checked={enabled}
                            data-testid={`notif-pref-${opt.key}`}
                            onClick={() => toggleCategory(opt.key)}
                            className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
                              enabled
                                ? 'bg-amber-50/25 dark:bg-amber-950/10 hover:bg-stone-50 dark:hover:bg-stone-900/50'
                                : 'bg-white dark:bg-[#181F26] hover:bg-stone-50 dark:hover:bg-stone-900/50 opacity-80'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-[13px] font-semibold text-stone-900 dark:text-stone-100 leading-snug">
                                {opt.label}
                              </div>
                              <div className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug mt-0.5">
                                {opt.description}
                              </div>
                            </div>
                            <span
                              className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors ${
                                enabled ? 'bg-amber-700' : 'bg-stone-200 dark:bg-stone-700'
                              }`}
                            >
                              <span
                                className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                                  enabled ? 'translate-x-4' : 'translate-x-0'
                                }`}
                              />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto divide-y divide-stone-100 dark:divide-stone-800">
                  {isLoading && notificationsList.length === 0 ? (
                    <div className="p-6 text-center text-xs text-stone-500 dark:text-stone-400">
                      Loading notifications...
                    </div>
                  ) : notificationsList.length === 0 ? (
                    <div className="py-10 px-6 text-center space-y-1.5">
                      <Bell className="w-6 h-6 text-stone-300 dark:text-stone-600 mx-auto" />
                      <div className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                        All caught up
                      </div>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        {enabledCount === 0
                          ? 'All notification types are muted in settings.'
                          : 'No notifications right now.'}
                      </p>
                    </div>
                  ) : (
                    notificationsList.map((n) => (
                      <SwipeableNotificationRow
                        key={n.id}
                        notification={n}
                        deleting={deletingIds.has(n.id)}
                        onSelect={handleSelectNotification}
                        onSwipeDelete={handleDeleteNotification}
                      />
                    ))
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Single Notification Full-Screen / Large Detail Modal */}
      <ModalDialog
        open={Boolean(selectedNotification)}
        onClose={() => setSelectedNotification(null)}
        title={selectedNotification?.title || 'Notification'}
        subtitle={
          selectedNotification
            ? `${getNotificationCategoryLabel(selectedNotification.type)}${
                formatNotificationTimestamp(selectedNotification.createdAt)
                  ? ` · ${formatNotificationTimestamp(selectedNotification.createdAt)}`
                  : ''
              }`
            : undefined
        }
        maxWidth="max-w-lg"
      >
        {selectedNotification && (
          <div data-testid="notification-detail-modal" className="space-y-5">
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                <span className="font-semibold text-amber-800 dark:text-amber-400">
                  {getNotificationCategoryLabel(selectedNotification.type)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    {formatNotificationTimestamp(selectedNotification.createdAt) || 'Just now'}
                  </span>
                </span>
              </div>
              <p className="text-sm sm:text-[15px] text-stone-800 dark:text-stone-200 leading-relaxed whitespace-pre-wrap break-words">
                {selectedNotification.message}
              </p>
            </div>

            <div className="flex items-center justify-end pt-1">
              <button
                type="button"
                data-testid="notification-detail-delete-btn"
                disabled={deletingIds.has(selectedNotification.id)}
                onClick={() => handleDeleteNotification(selectedNotification)}
                className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>
                  {deletingIds.has(selectedNotification.id)
                    ? 'Deleting...'
                    : 'Delete Notification'}
                </span>
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </>
  );
}
