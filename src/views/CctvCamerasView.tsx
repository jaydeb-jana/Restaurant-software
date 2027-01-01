import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Camera,
  Film,
  Grid2x2,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { PageHeader, ModalDialog } from '../components/ui/Primitives';
import { CustomSelect } from '../components/ui/CustomSelect';
import { CctvCameraCard } from '../components/cctv/CctvCameraCard';
import { ConnectCctvModal } from '../components/cctv/ConnectCctvModal';
import { CctvFullscreenModal } from '../components/cctv/CctvFullscreenModal';
import {
  buildCctvZoneOptions,
  canViewCctvSection,
  captureCameraSnapshot,
} from '../lib/cctv';
import {
  buildDemoCameraFromPayload,
  loadDemoCameras,
  resetDemoCameras,
  saveDemoCameras,
} from '../lib/cctvDemo';
import type {
  CctvCamera,
  CctvCameraFormPayload,
  CctvLayoutMode,
  CctvStatusFilter,
} from '../types/cctv';
import type { DiningTable, DiningZone } from '../types/restaurant';

interface CctvCamerasViewProps {
  userRole: string;
}

const LAYOUT_PREF_KEY = 'restocraft:cctv_layout_mode';

export function CctvCamerasView({ userRole }: CctvCamerasViewProps) {
  const qc = useQueryClient();
  const activeTenantId = useAppStore((s) => s.activeTenantId);
  const firebaseUser = useAppStore((s) => s.firebaseUser);
  const addToast = useAppStore((s) => s.addToast);

  const canAccessCctv = canViewCctvSection(userRole);

  // Real backend cameras (preserved intact alongside simulated demo feeds)
  const {
    data: realCameras = [],
    isLoading: realLoading,
    refetch: refetchReal,
  } = useQuery<CctvCamera[]>({
    queryKey: ['cctv-cameras', activeTenantId],
    queryFn: () => apiFetch<CctvCamera[]>('/api/cctv/cameras'),
    enabled: canAccessCctv,
    staleTime: 15_000,
    retry: 0,
  });

  // Realistic simulated demo cameras persisted per-tenant in localStorage
  const [demoCameras, setDemoCameras] = useState<CctvCamera[]>(() =>
    loadDemoCameras(activeTenantId || 1)
  );

  useEffect(() => {
    setDemoCameras(loadDemoCameras(activeTenantId || 1));
  }, [activeTenantId]);

  const updateDemoList = (updater: (prev: CctvCamera[]) => CctvCamera[]) => {
    setDemoCameras((prev) => {
      const next = updater(prev);
      saveDemoCameras(activeTenantId || 1, next);
      return next;
    });
  };

  // Combine real cameras first, then demo cameras
  const cameras = useMemo(
    () => [...realCameras, ...demoCameras],
    [realCameras, demoCameras]
  );

  const { data: floorTables = [] } = useQuery<DiningTable[]>({
    queryKey: ['tables', activeTenantId],
    queryFn: () => apiFetch<DiningTable[]>('/api/tables'),
    enabled: canAccessCctv,
    staleTime: 60_000,
    retry: 0,
  });

  const { data: floorZones = [] } = useQuery<DiningZone[]>({
    queryKey: ['table-zones', activeTenantId],
    queryFn: () => apiFetch<DiningZone[]>('/api/table-zones'),
    enabled: canAccessCctv,
    staleTime: 60_000,
    retry: 0,
  });

  const zoneOptions = useMemo(
    () => buildCctvZoneOptions(floorTables, floorZones),
    [floorTables, floorZones]
  );

  // Filters & view layout state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<CctvStatusFilter>('all');
  const [zoneFilter, setZoneFilter] = useState('all');
  const [layoutMode, setLayoutMode] = useState<CctvLayoutMode>(() => {
    if (typeof window === 'undefined') return '2x2';
    const saved = window.localStorage.getItem(LAYOUT_PREF_KEY);
    return saved === '2x2' || saved === '3x3' || saved === 'list' ? saved : '2x2';
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LAYOUT_PREF_KEY, layoutMode);
    }
  }, [layoutMode]);

  const [mutedMap, setMutedMap] = useState<Record<string, boolean>>({});
  const [playingMap, setPlayingMap] = useState<Record<string, boolean>>({});
  const [retryingIds, setRetryingIds] = useState<Record<string, boolean>>({});

  // Modal states
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [editingCamera, setEditingCamera] = useState<CctvCamera | null>(null);
  const [fullscreenCameraId, setFullscreenCameraId] = useState<string | null>(null);
  const [deletingCamera, setDeletingCamera] = useState<CctvCamera | null>(null);

  const saveRealMutation = useMutation({
    mutationFn: async (payload: CctvCameraFormPayload) => {
      if (payload.id) {
        return await apiFetch<CctvCamera>(`/api/cctv/cameras/${encodeURIComponent(payload.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return await apiFetch<CctvCamera>('/api/cctv/cameras', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: ['cctv-cameras', activeTenantId] });
      setConnectModalOpen(false);
      setEditingCamera(null);
      if (saved.status === 'online') {
        addToast({
          type: 'success',
          title: 'Real camera connected',
          description: `${saved.name} verified online and ready for live view.`,
        });
      } else {
        addToast({
          type: 'info',
          title: 'Camera saved (currently offline)',
          description: saved.lastError || `${saved.name} could not be reached yet.`,
        });
      }
    },
  });

  const deleteRealMutation = useMutation({
    mutationFn: async (cameraId: string) => {
      await apiFetch(`/api/cctv/cameras/${encodeURIComponent(cameraId)}`, {
        method: 'DELETE',
      });
      return cameraId;
    },
    onSuccess: (removedId) => {
      void qc.invalidateQueries({ queryKey: ['cctv-cameras', activeTenantId] });
      if (fullscreenCameraId === removedId) {
        setFullscreenCameraId(null);
      }
      const removedName = deletingCamera?.name || 'Camera';
      setDeletingCamera(null);
      addToast({
        type: 'info',
        title: 'Camera disconnected',
        description: `${removedName} was removed.`,
      });
    },
    onError: (err) => {
      addToast({
        type: 'error',
        title: 'Could not remove camera',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    },
  });

  const counts = useMemo(() => {
    let online = 0;
    let offline = 0;
    cameras.forEach((cam) => {
      if (cam.status === 'online') online += 1;
      else if (cam.status === 'offline') offline += 1;
    });
    return {
      all: cameras.length,
      online,
      offline,
    };
  }, [cameras]);

  const filterZoneOptions = useMemo(() => {
    const unique = new Set<string>();
    cameras.forEach((cam) => cam.assignedZones.forEach((z) => unique.add(z)));
    return [
      { value: 'all', label: 'All Zones & Tables' },
      ...Array.from(unique)
        .sort((a, b) => a.localeCompare(b))
        .map((label) => ({ value: label, label })),
    ];
  }, [cameras]);

  const filteredCameras = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cameras.filter((cam) => {
      if (statusFilter === 'online' && cam.status !== 'online') return false;
      if (statusFilter === 'offline' && cam.status !== 'offline') return false;
      if (zoneFilter !== 'all' && !cam.assignedZones.includes(zoneFilter)) return false;
      if (q) {
        const hay = [cam.name, cam.host, cam.brand, ...cam.assignedZones]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cameras, searchQuery, statusFilter, zoneFilter]);

  const fullscreenCamera = useMemo(
    () => cameras.find((c) => c.id === fullscreenCameraId) || null,
    [cameras, fullscreenCameraId]
  );

  const hasActiveFilters =
    statusFilter !== 'all' || zoneFilter !== 'all' || searchQuery.trim().length > 0;

  const handleOpenAddModal = () => {
    setEditingCamera(null);
    setConnectModalOpen(true);
  };

  const handleOpenEditModal = (camera: CctvCamera) => {
    setEditingCamera(camera);
    setConnectModalOpen(true);
  };

  const handleSaveCamera = async (payload: CctvCameraFormPayload) => {
    // Save simulated/demo camera locally
    if (payload.connectionMode === 'demo' || payload.isDemo) {
      const existing = payload.id
        ? demoCameras.find((c) => c.id === payload.id) || null
        : null;
      const savedDemo = buildDemoCameraFromPayload(payload, existing);
      updateDemoList((prev) =>
        existing
          ? prev.map((c) => (c.id === existing.id ? savedDemo : c))
          : [...prev, savedDemo]
      );
      setConnectModalOpen(false);
      setEditingCamera(null);
      addToast({
        type: 'success',
        title: existing ? 'Camera updated' : 'Demo camera added',
        description: `${savedDemo.name} is ready with live simulated footage.`,
      });
      return;
    }

    // Otherwise persist real RTSP / HLS camera via backend API
    await saveRealMutation.mutateAsync(payload);
  };

  const handleConfirmDelete = () => {
    if (!deletingCamera) return;
    if (deletingCamera.isDemo || deletingCamera.streamKind === 'demo') {
      const removedId = deletingCamera.id;
      const removedName = deletingCamera.name;
      updateDemoList((prev) => prev.filter((c) => c.id !== removedId));
      if (fullscreenCameraId === removedId) {
        setFullscreenCameraId(null);
      }
      setDeletingCamera(null);
      addToast({
        type: 'info',
        title: 'Camera removed',
        description: `${removedName} was disconnected.`,
      });
      return;
    }
    deleteRealMutation.mutate(deletingCamera.id);
  };

  const handleLoadOrResetDemo = () => {
    const fresh = resetDemoCameras(activeTenantId || 1);
    setDemoCameras(fresh);
    setPlayingMap({});
    addToast({
      type: 'success',
      title: 'Demo cameras loaded',
      description: `${fresh.length} realistic restaurant CCTV feeds are active.`,
    });
  };

  const handleToggleMute = (camera: CctvCamera) => {
    if (!camera.supportsAudio) return;
    setMutedMap((prev) => {
      const nextMuted = !(prev[camera.id] ?? true);
      addToast({
        type: 'info',
        title: nextMuted ? `${camera.name} muted` : `${camera.name} audio enabled`,
        description: nextMuted
          ? 'Camera microphone indicator muted.'
          : 'Live audio meter active on feed.',
      });
      return { ...prev, [camera.id]: nextMuted };
    });
  };

  const handleTogglePlay = (camera: CctvCamera) => {
    setPlayingMap((prev) => {
      const nextPlaying = !(prev[camera.id] ?? true);
      return { ...prev, [camera.id]: nextPlaying };
    });
  };

  const handleToggleDemoOffline = (camera: CctvCamera) => {
    if (!camera.isDemo && camera.streamKind !== 'demo') return;
    if (camera.status === 'offline') {
      void handleRetryConnection(camera);
      return;
    }
    const nowIso = new Date().toISOString();
    updateDemoList((prev) =>
      prev.map((c) =>
        c.id === camera.id
          ? {
              ...c,
              status: 'offline',
              lastError: 'Simulated signal loss. Click Retry Connection to bring it back online.',
              lastCheckedAt: nowIso,
              updatedAt: nowIso,
            }
          : c
      )
    );
    addToast({
      type: 'info',
      title: `${camera.name} offline`,
      description: 'Use Retry Connection or the Offline filter to test recovery.',
    });
  };

  const handleCaptureSnapshot = async (
    camera: CctvCamera,
    videoEl: HTMLVideoElement | null,
    canvasEl?: HTMLCanvasElement | null
  ) => {
    const authHeaders: Record<string, string> = {};
    if (Number.isInteger(activeTenantId) && activeTenantId > 0) {
      authHeaders['x-tenant-id'] = String(activeTenantId);
    }
    if (firebaseUser?.idToken) {
      authHeaders.Authorization = `Bearer ${firebaseUser.idToken}`;
    }

    const result = await captureCameraSnapshot({
      camera,
      videoEl,
      canvasEl,
      authHeaders,
    });
    if (result.ok) {
      addToast({
        type: 'success',
        title: 'Snapshot downloaded',
        description: `${result.filename} saved from ${camera.name}.`,
      });
    } else {
      addToast({
        type: 'error',
        title: 'Snapshot failed',
        description: result.error || 'Camera stream is not delivering frames right now.',
      });
    }
  };

  const handleRetryConnection = async (camera: CctvCamera) => {
    setRetryingIds((prev) => ({ ...prev, [camera.id]: true }));

    // Smooth reconnect simulation for demo cameras
    if (camera.isDemo || camera.streamKind === 'demo') {
      window.setTimeout(() => {
        const nowIso = new Date().toISOString();
        updateDemoList((prev) =>
          prev.map((c) =>
            c.id === camera.id
              ? {
                  ...c,
                  status: 'online',
                  lastError: undefined,
                  lastCheckedAt: nowIso,
                  updatedAt: nowIso,
                }
              : c
          )
        );
        setRetryingIds((prev) => ({ ...prev, [camera.id]: false }));
        addToast({
          type: 'success',
          title: `${camera.name} is back online`,
          description: 'Live simulated feed reconnected successfully.',
        });
      }, 1100);
      return;
    }

    try {
      const updated = await apiFetch<CctvCamera>(
        `/api/cctv/cameras/${encodeURIComponent(camera.id)}/probe`,
        { method: 'POST' }
      );
      qc.setQueryData<CctvCamera[]>(['cctv-cameras', activeTenantId], (prev = []) =>
        prev.map((c) => (c.id === updated.id ? updated : c))
      );
      if (updated.status === 'online') {
        addToast({
          type: 'success',
          title: `${updated.name} is online`,
          description: 'Live stream verified and starting playback.',
        });
      } else {
        addToast({
          type: 'error',
          title: `${updated.name} unreachable`,
          description: updated.lastError || 'Check IP, port forwarding, and credentials.',
        });
      }
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Probe failed',
        description: err instanceof Error ? err.message : 'Unable to probe camera.',
      });
    } finally {
      setRetryingIds((prev) => ({ ...prev, [camera.id]: false }));
    }
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setZoneFilter('all');
  };

  if (!canAccessCctv) {
    return (
      <div className="max-w-lg mx-auto my-12 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-8 text-center space-y-3 shadow-sm">
        <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
          Owner or Manager Access Required
        </h2>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          Live CCTV camera feeds and DVR connection credentials are restricted to restaurant
          Owners and Managers.
        </p>
      </div>
    );
  }

  const gridClassName =
    layoutMode === '3x3'
      ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4'
      : 'grid grid-cols-1 md:grid-cols-2 gap-5';

  const hasDemoCameras = demoCameras.length > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="CCTV Cameras"
        description="Monitor live feeds and link cameras to restaurant tables/zones."
        actions={
          <div className="flex items-center gap-2">
            {hasDemoCameras && (
              <button
                type="button"
                onClick={handleLoadOrResetDemo}
                title="Reset demo CCTV feeds to defaults"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Reset Demo</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shadow-[0_1px_2px_rgba(120,53,15,0.28)]"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Connect CCTV</span>
            </button>
          </div>
        }
      />

      {realLoading && cameras.length === 0 ? (
        <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl py-16 px-6 flex flex-col items-center justify-center gap-3 text-stone-500 dark:text-stone-400">
          <Loader2 className="w-6 h-6 animate-spin text-amber-700 dark:text-amber-400" />
          <span className="text-sm">Loading cameras...</span>
        </div>
      ) : cameras.length === 0 ? (
        <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl py-16 px-6 text-center shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
          <div className="w-14 h-14 rounded-2xl bg-stone-100 dark:bg-stone-800/80 text-stone-500 dark:text-stone-400 flex items-center justify-center mx-auto mb-4">
            <Camera className="w-7 h-7" />
          </div>
          <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
            No CCTV cameras connected yet
          </h2>
          <p className="mt-1.5 text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto leading-relaxed">
            Load realistic restaurant demo feeds to test every control right away, or connect your
            real RTSP / HLS camera stream.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleLoadOrResetDemo}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100 text-sm font-semibold transition-colors"
            >
              <Film className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              <span>Load Demo Cameras</span>
            </button>
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white text-sm font-semibold transition-colors shadow-[0_1px_2px_rgba(120,53,15,0.28)]"
            >
              <Plus className="w-4 h-4" />
              <span>Connect CCTV</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <div
                className="inline-flex items-center gap-1 p-1 rounded-xl bg-stone-200/60 dark:bg-stone-900/90 border border-stone-200/80 dark:border-stone-800"
                role="tablist"
                aria-label="Filter cameras by status"
              >
                {(
                  [
                    { id: 'all', label: 'All', count: counts.all },
                    { id: 'online', label: 'Online', count: counts.online },
                    { id: 'offline', label: 'Offline', count: counts.offline },
                  ] as const
                ).map((tab) => {
                  const active = statusFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setStatusFilter(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                          : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span className="font-mono-num text-[11px] text-stone-400 dark:text-stone-500">
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <CustomSelect
                value={zoneFilter}
                onChange={setZoneFilter}
                options={filterZoneOptions}
                size="sm"
                ariaLabel="Filter cameras by zone or table"
                className="w-48"
              />
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search camera or zone..."
                  aria-label="Search cameras"
                  className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 pl-9 pr-3 py-2 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-600/20"
                />
              </div>

              <div
                className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-stone-200/60 dark:bg-stone-900/90 border border-stone-200/80 dark:border-stone-800 shrink-0"
                role="group"
                aria-label="Camera layout mode"
              >
                <button
                  type="button"
                  onClick={() => setLayoutMode('2x2')}
                  title="2x2 Grid"
                  aria-label="2x2 Grid layout"
                  aria-pressed={layoutMode === '2x2'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    layoutMode === '2x2'
                      ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  <Grid2x2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline font-mono-num">2×2</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutMode('3x3')}
                  title="3x3 Grid"
                  aria-label="3x3 Grid layout"
                  aria-pressed={layoutMode === '3x3'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    layoutMode === '3x3'
                      ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline font-mono-num">3×3</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutMode('list')}
                  title="List View"
                  aria-label="List view layout"
                  aria-pressed={layoutMode === 'list'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    layoutMode === 'list'
                      ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">List</span>
                </button>
              </div>
            </div>
          </div>

          {filteredCameras.length === 0 ? (
            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl py-12 px-6 text-center">
              <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                No cameras match your filters
              </h3>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Try clearing the search query or selecting another zone or status filter.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-4 px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : layoutMode === 'list' ? (
            <div className="space-y-3">
              {filteredCameras.map((camera) => (
                <CctvCameraCard
                  key={camera.id}
                  camera={camera}
                  variant="list"
                  muted={mutedMap[camera.id] ?? true}
                  playing={playingMap[camera.id] ?? true}
                  retrying={Boolean(retryingIds[camera.id])}
                  onTogglePlay={handleTogglePlay}
                  onToggleMute={handleToggleMute}
                  onLiveView={(cam) => setFullscreenCameraId(cam.id)}
                  onSnapshot={handleCaptureSnapshot}
                  onEdit={handleOpenEditModal}
                  onDelete={(cam) => setDeletingCamera(cam)}
                  onRetryConnection={(cam) => void handleRetryConnection(cam)}
                />
              ))}
            </div>
          ) : (
            <div className={gridClassName}>
              {filteredCameras.map((camera) => (
                <CctvCameraCard
                  key={camera.id}
                  camera={camera}
                  variant="grid"
                  muted={mutedMap[camera.id] ?? true}
                  playing={playingMap[camera.id] ?? true}
                  retrying={Boolean(retryingIds[camera.id])}
                  onTogglePlay={handleTogglePlay}
                  onToggleMute={handleToggleMute}
                  onLiveView={(cam) => setFullscreenCameraId(cam.id)}
                  onSnapshot={handleCaptureSnapshot}
                  onEdit={handleOpenEditModal}
                  onDelete={(cam) => setDeletingCamera(cam)}
                  onRetryConnection={(cam) => void handleRetryConnection(cam)}
                />
              ))}
            </div>
          )}

          {hasDemoCameras && (
            <div className="text-[11px] text-stone-400 dark:text-stone-500 text-center pt-1">
              Demo footage active with simulated live feeds — click any feed for PTZ zoom, IR night mode, snapshot export, and offline recovery testing. Real RTSP/HLS cameras can also be added anytime via Connect CCTV.
            </div>
          )}
        </>
      )}

      <ConnectCctvModal
        open={connectModalOpen}
        onClose={() => {
          setConnectModalOpen(false);
          setEditingCamera(null);
        }}
        editingCamera={editingCamera}
        zoneOptions={zoneOptions}
        saving={saveRealMutation.isPending}
        onSave={handleSaveCamera}
      />

      <CctvFullscreenModal
        camera={fullscreenCamera}
        cameras={filteredCameras.length > 0 ? filteredCameras : cameras}
        muted={fullscreenCamera ? (mutedMap[fullscreenCamera.id] ?? true) : true}
        playing={fullscreenCamera ? (playingMap[fullscreenCamera.id] ?? true) : true}
        retrying={fullscreenCamera ? Boolean(retryingIds[fullscreenCamera.id]) : false}
        onSelectCamera={(cam) => setFullscreenCameraId(cam.id)}
        onTogglePlay={handleTogglePlay}
        onToggleMute={handleToggleMute}
        onToggleDemoOffline={handleToggleDemoOffline}
        onSnapshot={handleCaptureSnapshot}
        onEdit={handleOpenEditModal}
        onRetryConnection={(cam) => void handleRetryConnection(cam)}
        onClose={() => setFullscreenCameraId(null)}
      />

      <ModalDialog
        open={Boolean(deletingCamera)}
        onClose={() => setDeletingCamera(null)}
        title="Disconnect CCTV Camera"
        subtitle="Remove this camera feed from your monitoring wall."
        maxWidth="max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeletingCamera(null)}
              disabled={deleteRealMutation.isPending}
              className="px-4 py-2 rounded-lg text-xs sm:text-sm font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={deleteRealMutation.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition-colors"
            >
              {deleteRealMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              <span>Disconnect Camera</span>
            </button>
          </div>
        }
      >
        <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
          Are you sure you want to disconnect{' '}
          <strong className="text-stone-900 dark:text-stone-100">{deletingCamera?.name}</strong>?
          {deletingCamera?.isDemo
            ? ' You can restore default demo cameras anytime using Reset Demo.'
            : ' Its encrypted credentials and zone links will be deleted permanently.'}
        </p>
      </ModalDialog>
    </div>
  );
}
