import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  QrCode,
  Plus,
  ExternalLink,
  Users,
  Layers,
  MoreVertical,
  Pencil,
  Trash2,
  AlertTriangle,
  Search,
  X,
  Download,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  filterTablesBySearchAndStatus,
  formatTableDisplayName,
  groupTablesByZones,
  isDuplicateTableNumber,
  normalizeStrictTableNumber,
} from '../lib/restaurant-engine';
import {
  buildQrDownloadFileName,
  renderPlainQrPng,
  renderQrStandeePng,
  triggerPngDownload,
} from '../lib/qr-standee';
import {
  ALL_SEAT_SIDES,
  encodeTableShapeSpec,
  formatSeatingSidesSummary,
  getTableShapeLabel,
  parseTableShapeSpec,
  type TableSeatSides,
} from '../lib/table-geometry';
import { CustomSelect } from '../components/ui/CustomSelect';
import {
  TableSeatingSidesPicker,
  TableShapePicker,
  TableVisual,
} from '../components/tables/TableVisual';
import { useAppStore } from '../store/useAppStore';
import { EmptyState, ModalDialog, PageHeader } from '../components/ui/Primitives';
import { SkeletonCardGrid } from '../components/ui/Skeletons';
import { userHasPermission } from '../lib/team-roles';
import type { Branch, DiningTable, DiningZone, TableShape, Tenant } from '../types/restaurant';

export function TablesReservationsView({
  tenant,
  branches,
  userRole = 'owner',
  userPermissions,
}: {
  tenant?: Tenant;
  branches: Branch[];
  userRole?: string;
  userPermissions?: string[] | null;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeTenantId, activeBranchId, addToast } = useAppStore();
  const effectiveBranchId = activeBranchId || branches[0]?.id || 1;
  const canManageTables = userHasPermission(userRole, userPermissions, 'tables:manage');

  // Filters & search
  const [selectedZoneFilter, setSelectedZoneFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Create New Area / Room Modal
  const [newZoneModalOpen, setNewZoneModalOpen] = useState(false);
  const [newZoneName, setNewZoneName] = useState('');
  const [newZoneDesc, setNewZoneDesc] = useState('');
  const [creatingZone, setCreatingZone] = useState(false);
  const [zoneFormError, setZoneFormError] = useState('');

  // Manage Area / Room Modal (Rename + Delete)
  const [managingZone, setManagingZone] = useState<DiningZone | null>(null);
  const [renameZoneName, setRenameZoneName] = useState('');
  const [renameZoneDesc, setRenameZoneDesc] = useState('');
  const [savingZoneChanges, setSavingZoneChanges] = useState(false);
  const [manageZoneError, setManageZoneError] = useState('');

  // Delete Area Confirmation Modal
  const [deletingZone, setDeletingZone] = useState<DiningZone | null>(null);
  const [deletingZoneInFlight, setDeletingZoneInFlight] = useState(false);

  // Add / Edit Table Modal
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<DiningTable | null>(null);
  const [tableNumber, setTableNumber] = useState('');
  const [tableZone, setTableZone] = useState('');
  const [tableCapacity, setTableCapacity] = useState('4');
  const [tableShape, setTableShape] = useState<TableShape>('rectangle');
  const [tableSeatSides, setTableSeatSides] = useState<TableSeatSides>({ ...ALL_SEAT_SIDES });
  const [submittingTable, setSubmittingTable] = useState(false);
  const [tableFormError, setTableFormError] = useState('');

  // Delete Table Confirmation Modal
  const [deletingTable, setDeletingTable] = useState<DiningTable | null>(null);
  const [deletingTableInFlight, setDeletingTableInFlight] = useState(false);

  // Inspect Table Modal (shows live seated count on click)
  const [inspectingTable, setInspectingTable] = useState<DiningTable | null>(null);

  // Active 3-dots dropdown menu key (e.g. "zone-1" or "table-12")
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);

  useEffect(() => {
    if (!openMenuKey) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-action-menu-root]')) return;
      setOpenMenuKey(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuKey(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuKey]);

  // QR Code & Standee Modal (supports both individual Table QR and Area/Zone QR)
  const [qrModal, setQrModal] = useState<{
    mode: 'table' | 'zone';
    tableNumber: string;
    zone: string;
    capacity: number;
    tableCount?: number;
    qrToken: string;
    menuUrl: string;
    dataUrl: string;
    plainQrUrl: string;
    standeeUrl: string;
  } | null>(null);
  const [qrPreviewTab, setQrPreviewTab] = useState<'qr' | 'standee'>('standee');
  const [downloadingVariant, setDownloadingVariant] = useState<'qr' | 'standee' | null>(null);
  const [previewOccupancyMode, setPreviewOccupancyMode] = useState<'empty' | 'mixed' | 'full'>('mixed');

  const { data: zones = [], isLoading: zonesLoading } = useQuery<DiningZone[]>({
    queryKey: ['table-zones', activeTenantId, effectiveBranchId],
    queryFn: () => apiFetch(`/api/table-zones?branchId=${effectiveBranchId}`),
  });

  const { data: tables = [], isLoading: tablesLoading } = useQuery<DiningTable[]>({
    queryKey: ['tables', activeTenantId, effectiveBranchId],
    queryFn: () => apiFetch(`/api/tables?branchId=${effectiveBranchId}`),
  });

  // Unfiltered grouping for area tabs & counts
  const allGroupedZones = useMemo(() => groupTablesByZones(zones, tables), [zones, tables]);

  // Filtered tables based on search
  const filteredTables = useMemo(
    () => filterTablesBySearchAndStatus(tables, searchQuery, 'all'),
    [tables, searchQuery]
  );

  // Grouped view reflecting active room tab & search
  const filteredGroupedZones = useMemo(() => {
    const hasSearch = searchQuery.trim().length > 0;
    const baseGroups = groupTablesByZones(zones, filteredTables);
    if (selectedZoneFilter !== 'all') {
      return baseGroups.filter(
        (g) => g.name.trim().toLowerCase() === selectedZoneFilter.trim().toLowerCase()
      );
    }
    return hasSearch ? baseGroups.filter((g) => g.tables.length > 0) : baseGroups;
  }, [zones, filteredTables, selectedZoneFilter, searchQuery]);

  const hasLiveTableOccupancy = useMemo(
    () => tables.some((t) => t.status === 'occupied' || (t.currentGuests || 0) > 0),
    [tables]
  );

  // Maps table order to deterministic visual occupancy so empty & occupied chairs are previewed
  // seamlessly whenever live occupancy data hasn't started flowing yet.
  const tableOccupancyMap = useMemo(() => {
    const map = new Map<number, number>();
    tables.forEach((t, idx) => {
      if (hasLiveTableOccupancy) {
        if (t.status === 'occupied') {
          map.set(t.id, t.currentGuests > 0 ? Math.min(t.capacity, t.currentGuests) : t.capacity);
        } else {
          map.set(t.id, 0);
        }
        return;
      }
      const cap = Math.max(1, t.capacity || 4);
      const slot = idx % 5;
      if (slot === 0 || slot === 2) {
        map.set(t.id, 0); // Completely empty table
      } else if (slot === 3) {
        map.set(t.id, cap); // Fully seated table
      } else if (slot === 1) {
        map.set(t.id, Math.max(1, Math.min(cap, Math.round(cap * 0.67)))); // Partially seated
      } else {
        map.set(t.id, Math.max(1, Math.floor(cap / 2))); // Half seated
      }
    });
    return map;
  }, [tables, hasLiveTableOccupancy]);

  const floorMetrics = useMemo(() => {
    let totalSeats = 0;
    for (const t of tables) {
      totalSeats += t.capacity || 0;
    }
    return {
      totalTables: tables.length,
      totalAreas: allGroupedZones.length,
      totalSeats,
    };
  }, [tables, allGroupedZones.length]);

  function invalidateFloorData() {
    queryClient.invalidateQueries({ queryKey: ['tables'] });
    queryClient.invalidateQueries({ queryKey: ['table-zones'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  }

  function openAddTableModal(preselectedZoneName?: string) {
    setEditingTable(null);
    setTableNumber('');
    const fallbackZone =
      preselectedZoneName || (selectedZoneFilter !== 'all' ? selectedZoneFilter : '');
    setTableZone(fallbackZone);
    setTableCapacity('4');
    setTableShape('rectangle');
    setTableSeatSides({ ...ALL_SEAT_SIDES });
    setTableFormError('');
    setTableModalOpen(true);
  }

  function openEditTableModal(table: DiningTable) {
    const parsedSpec = parseTableShapeSpec(table.shape);
    setEditingTable(table);
    setTableNumber(table.tableNumber.replace(/\D+/g, ''));
    setTableZone(table.zone);
    setTableCapacity(String(table.capacity));
    setTableShape(parsedSpec.shape);
    setTableSeatSides(parsedSpec.sides);
    setTableFormError('');
    setTableModalOpen(true);
  }

  function openManageZoneModal(zone: DiningZone) {
    setManagingZone(zone);
    setRenameZoneName(zone.name);
    setRenameZoneDesc(zone.description || '');
    setManageZoneError('');
  }

  async function handleCreateZone(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = newZoneName.trim();
    if (!cleanName) {
      setZoneFormError('Please enter a room or area name.');
      return;
    }
    setCreatingZone(true);
    setZoneFormError('');
    try {
      const created = await apiFetch<DiningZone>('/api/table-zones', {
        method: 'POST',
        body: JSON.stringify({
          branchId: effectiveBranchId,
          name: cleanName,
          description: newZoneDesc.trim(),
        }),
      });
      invalidateFloorData();
      setNewZoneModalOpen(false);
      setNewZoneName('');
      setNewZoneDesc('');
      setSelectedZoneFilter(created.name);
      addToast({
        type: 'success',
        title: `Area "${created.name}" created`,
        description: 'You can now add tables inside this room or area.',
      });
    } catch (err: unknown) {
      setZoneFormError(err instanceof Error ? err.message : 'Failed to create area');
    } finally {
      setCreatingZone(false);
    }
  }

  async function handleSaveZoneChanges(e: React.FormEvent) {
    e.preventDefault();
    if (!managingZone) return;
    const cleanName = renameZoneName.trim();
    if (!cleanName) {
      setManageZoneError('Room or area name cannot be empty.');
      return;
    }
    setSavingZoneChanges(true);
    setManageZoneError('');
    try {
      const updated = await apiFetch<DiningZone>(`/api/table-zones/${managingZone.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: cleanName,
          description: renameZoneDesc.trim(),
        }),
      });
      invalidateFloorData();
      if (selectedZoneFilter.toLowerCase() === managingZone.name.toLowerCase()) {
        setSelectedZoneFilter(updated.name);
      }
      setManagingZone(null);
      addToast({ type: 'success', title: `Updated area to "${updated.name}"` });
    } catch (err: unknown) {
      setManageZoneError(err instanceof Error ? err.message : 'Failed to update area');
    } finally {
      setSavingZoneChanges(false);
    }
  }

  async function handleConfirmDeleteZone() {
    if (!deletingZone) return;
    setDeletingZoneInFlight(true);
    try {
      const res = await apiFetch<{ ok: boolean; deletedTablesCount: number }>(
        `/api/table-zones/${deletingZone.id}`,
        { method: 'DELETE' }
      );
      invalidateFloorData();
      if (selectedZoneFilter.toLowerCase() === deletingZone.name.toLowerCase()) {
        setSelectedZoneFilter('all');
      }
      setDeletingZone(null);
      setManagingZone(null);
      addToast({
        type: 'success',
        title: `Area "${deletingZone.name}" deleted`,
        description:
          res.deletedTablesCount > 0
            ? `${res.deletedTablesCount} table${res.deletedTablesCount === 1 ? '' : 's'} inside this area were also removed.`
            : undefined,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not delete area',
      });
    } finally {
      setDeletingZoneInFlight(false);
    }
  }

  const normalizedTableInput = normalizeStrictTableNumber(tableNumber);
  const isDuplicateInput =
    Boolean(normalizedTableInput) &&
    isDuplicateTableNumber(tables, normalizedTableInput!, editingTable?.id);

  async function handleSaveTable(e: React.FormEvent) {
    e.preventDefault();
    const cleanNum = normalizeStrictTableNumber(tableNumber);
    const cleanZone = tableZone.trim();
    const parsedSeats = Number.parseInt(tableCapacity.trim(), 10);

    if (!cleanNum) {
      setTableFormError('Please enter a valid table number using digits only (1 to 9999).');
      return;
    }
    if (isDuplicateTableNumber(tables, cleanNum, editingTable?.id)) {
      setTableFormError(`Table number ${cleanNum} already exists. Please enter a different number.`);
      return;
    }
    if (!Number.isFinite(parsedSeats) || parsedSeats < 1 || parsedSeats > 50) {
      setTableFormError('Please enter a valid number of seats (1 to 50).');
      return;
    }
    if (!cleanZone) {
      setTableFormError('Please select a location / room / area for this table.');
      return;
    }

    const encodedShape = encodeTableShapeSpec(tableShape, tableSeatSides);

    setSubmittingTable(true);
    setTableFormError('');
    try {
      if (editingTable) {
        await apiFetch(`/api/tables/${editingTable.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            tableNumber: cleanNum,
            zone: cleanZone,
            capacity: parsedSeats,
            shape: encodedShape,
          }),
        });
        addToast({
          type: 'success',
          title: `${formatTableDisplayName(cleanNum)} updated`,
          description: `${parsedSeats} ${parsedSeats === 1 ? 'seat' : 'seats'} · ${getTableShapeLabel(encodedShape)} · ${cleanZone}`,
        });
      } else {
        await apiFetch('/api/tables', {
          method: 'POST',
          body: JSON.stringify({
            branchId: effectiveBranchId,
            tableNumber: cleanNum,
            zone: cleanZone,
            capacity: parsedSeats,
            shape: encodedShape,
          }),
        });
        addToast({
          type: 'success',
          title: `${formatTableDisplayName(cleanNum)} added to ${cleanZone}`,
          description: `${parsedSeats} ${parsedSeats === 1 ? 'seat' : 'seats'} · ${getTableShapeLabel(encodedShape)} · Unique QR code generated.`,
        });
      }
      invalidateFloorData();
      setTableModalOpen(false);
    } catch (err: unknown) {
      setTableFormError(err instanceof Error ? err.message : 'Failed to save table');
    } finally {
      setSubmittingTable(false);
    }
  }

  async function handleConfirmDeleteTable() {
    if (!deletingTable) return;
    setDeletingTableInFlight(true);
    try {
      await apiFetch(`/api/tables/${deletingTable.id}`, { method: 'DELETE' });
      invalidateFloorData();
      setDeletingTable(null);
      addToast({
        type: 'success',
        title: `${formatTableDisplayName(deletingTable.tableNumber)} deleted`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not delete table',
      });
    } finally {
      setDeletingTableInFlight(false);
    }
  }

  async function handleOpenQr(table: DiningTable) {
    try {
      const qr = await apiFetch<{
        tableNumber: string;
        qrToken: string;
        menuUrl: string;
        dataUrl: string;
      }>(`/api/tables/${table.id}/qr?origin=${encodeURIComponent(window.location.origin)}`);

      const [plainQrUrl, standeeUrl] = await Promise.all([
        renderPlainQrPng(qr.dataUrl),
        renderQrStandeePng({
          qrDataUrl: qr.dataUrl,
          restaurantName: tenant?.name,
          tableNumber: qr.tableNumber,
          zone: table.zone,
          capacity: table.capacity,
          primaryColor: tenant?.brandColor,
          mode: 'table',
        }),
      ]);

      setQrPreviewTab('standee');
      setQrModal({
        mode: 'table',
        ...qr,
        zone: table.zone,
        capacity: table.capacity,
        plainQrUrl,
        standeeUrl,
      });
    } catch {
      addToast({ type: 'error', title: 'Could not generate table QR code' });
    }
  }

  async function handleOpenZoneQr(zone: DiningZone) {
    try {
      const qr = await apiFetch<{
        zoneId: number;
        zoneName: string;
        description: string;
        qrToken: string;
        menuUrl: string;
        dataUrl: string;
        tableCount: number;
      }>(`/api/table-zones/${zone.id}/qr?origin=${encodeURIComponent(window.location.origin)}`);

      const [plainQrUrl, standeeUrl] = await Promise.all([
        renderPlainQrPng(qr.dataUrl),
        renderQrStandeePng({
          qrDataUrl: qr.dataUrl,
          restaurantName: tenant?.name,
          tableNumber: qr.zoneName,
          zone: qr.zoneName,
          primaryColor: tenant?.brandColor,
          mode: 'zone',
        }),
      ]);

      setQrPreviewTab('standee');
      setQrModal({
        mode: 'zone',
        tableNumber: qr.zoneName,
        zone: qr.zoneName,
        capacity: 0,
        tableCount: qr.tableCount,
        qrToken: qr.qrToken,
        menuUrl: qr.menuUrl,
        dataUrl: qr.dataUrl,
        plainQrUrl,
        standeeUrl,
      });
    } catch {
      addToast({ type: 'error', title: 'Could not generate Area QR code' });
    }
  }

  async function handleDownloadQr(variant: 'qr' | 'standee') {
    if (!qrModal) return;
    setDownloadingVariant(variant);
    try {
      const dataUrl =
        variant === 'standee'
          ? qrModal.standeeUrl ||
            (await renderQrStandeePng({
              qrDataUrl: qrModal.dataUrl,
              restaurantName: tenant?.name,
              tableNumber: qrModal.tableNumber,
              zone: qrModal.zone,
              capacity: qrModal.capacity,
              primaryColor: tenant?.brandColor,
              mode: qrModal.mode,
            }))
          : qrModal.plainQrUrl || (await renderPlainQrPng(qrModal.dataUrl));

      const filename = buildQrDownloadFileName(
        tenant?.name,
        qrModal.tableNumber,
        variant,
        qrModal.mode
      );
      triggerPngDownload(dataUrl, filename);
      addToast({
        type: 'success',
        title:
          variant === 'standee'
            ? qrModal.mode === 'zone'
              ? 'Area QR Standee downloaded'
              : 'QR Standee downloaded'
            : qrModal.mode === 'zone'
              ? 'Area QR Code downloaded'
              : 'QR Code downloaded',
        description: filename,
      });
    } catch {
      addToast({ type: 'error', title: 'Download failed. Please try again.' });
    } finally {
      setDownloadingVariant(null);
    }
  }

  const isLoading = zonesLoading || tablesLoading;
  const hasActiveSearch = searchQuery.trim().length > 0;

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="Tables & Areas"
        description={
          canManageTables
            ? 'Organize your rooms, halls, and floors, print Area QR codes (where guests enter their table number), or table-locked QR codes.'
            : 'View your live floor layout, room seating, and print Area or Table QR codes.'
        }
        actions={
          canManageTables ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setNewZoneName('');
                  setNewZoneDesc('');
                  setZoneFormError('');
                  setNewZoneModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-stone-200/90 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 hover:border-stone-300 dark:hover:border-stone-600 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-all whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400" />
                New Area / Room
              </button>
              <button
                type="button"
                onClick={() => openAddTableModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold shadow-xs transition-all whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Table
              </button>
            </>
          ) : undefined
        }
      />

      {/* Minimal Floor Configuration Summary Strip */}
      {!isLoading && allGroupedZones.length > 0 && (
        <div className="grid grid-cols-3 bg-white dark:bg-[#181F26] border border-stone-200/75 dark:border-stone-800/90 rounded-2xl overflow-hidden divide-x divide-stone-100 dark:divide-stone-800/80 shadow-[0_1px_2px_rgba(0,0,0,0.025)]">
          <div className="px-4 py-3.5 sm:px-6 sm:py-4 flex items-center gap-3.5 min-w-0">
            <div
              aria-hidden="true"
              className="hidden sm:flex w-9 h-9 rounded-xl bg-stone-50 dark:bg-stone-800/70 border border-stone-200/70 dark:border-stone-700/70 items-center justify-center text-stone-500 dark:text-stone-400 shrink-0"
            >
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-wider text-stone-400 dark:text-stone-500 truncate">
                Rooms & Areas
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5 flex-wrap">
                <span className="font-display text-xl sm:text-2xl font-bold font-mono-num tracking-tight text-stone-900 dark:text-stone-100">
                  {floorMetrics.totalAreas}
                </span>
                <span className="text-xs text-stone-400 dark:text-stone-500 hidden sm:inline">
                  configured
                </span>
              </div>
            </div>
          </div>

          <div className="px-4 py-3.5 sm:px-6 sm:py-4 flex items-center gap-3.5 min-w-0">
            <div
              aria-hidden="true"
              className="hidden sm:flex w-9 h-9 rounded-xl bg-stone-50 dark:bg-stone-800/70 border border-stone-200/70 dark:border-stone-700/70 items-center justify-center text-stone-500 dark:text-stone-400 shrink-0"
            >
              <QrCode className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-wider text-stone-400 dark:text-stone-500 truncate">
                Total Tables
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5 flex-wrap">
                <span className="font-display text-xl sm:text-2xl font-bold font-mono-num tracking-tight text-stone-900 dark:text-stone-100">
                  {floorMetrics.totalTables}
                </span>
                <span className="text-xs text-stone-400 dark:text-stone-500 hidden sm:inline">
                  QR ready
                </span>
              </div>
            </div>
          </div>

          <div className="px-4 py-3.5 sm:px-6 sm:py-4 flex items-center gap-3.5 min-w-0">
            <div
              aria-hidden="true"
              className="hidden sm:flex w-9 h-9 rounded-xl bg-stone-50 dark:bg-stone-800/70 border border-stone-200/70 dark:border-stone-700/70 items-center justify-center text-stone-500 dark:text-stone-400 shrink-0"
            >
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-wider text-stone-400 dark:text-stone-500 truncate">
                Total Capacity
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5 flex-wrap">
                <span className="font-display text-xl sm:text-2xl font-bold font-mono-num tracking-tight text-stone-900 dark:text-stone-100">
                  {floorMetrics.totalSeats}
                </span>
                <span className="text-xs text-stone-400 dark:text-stone-500">seats</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Unified Minimal Toolbar: Area Tabs + Search */}
      {!isLoading && allGroupedZones.length > 0 && (
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Interactive Room / Area Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 -mx-1 px-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedZoneFilter('all')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                selectedZoneFilter === 'all'
                  ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 shadow-xs'
                  : 'bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <span>All Areas</span>
              <span
                className={`font-mono-num text-[11px] ${
                  selectedZoneFilter === 'all'
                    ? 'text-stone-300 dark:text-stone-600'
                    : 'text-stone-400 dark:text-stone-500'
                }`}
              >
                {tables.length}
              </span>
            </button>

            {allGroupedZones.map((group) => {
              const isSelected =
                selectedZoneFilter !== 'all' &&
                selectedZoneFilter.trim().toLowerCase() === group.name.trim().toLowerCase();
              return (
                <div
                  key={group.zone?.id ?? group.name}
                  className={`inline-flex items-center rounded-xl transition-all shrink-0 ${
                    isSelected
                      ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 shadow-xs'
                      : 'bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:border-stone-300 dark:hover:border-stone-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedZoneFilter(group.name)}
                    className={`inline-flex items-center gap-1.5 pl-3.5 py-2 text-xs font-semibold whitespace-nowrap ${
                      group.zone ? 'pr-1.5' : 'pr-3.5'
                    }`}
                  >
                    <span>{group.name}</span>
                    <span
                      className={`font-mono-num text-[11px] ${
                        isSelected
                          ? 'text-stone-300 dark:text-stone-600'
                          : 'text-stone-400 dark:text-stone-500'
                      }`}
                    >
                      {group.tables.length}
                    </span>
                  </button>
                  {group.zone && (
                    <button
                      type="button"
                      onClick={() => openManageZoneModal(group.zone!)}
                      aria-label={`Manage area ${group.name}`}
                      className={`px-1.5 py-2 mr-0.5 rounded-lg transition-colors ${
                        isSelected
                          ? 'text-stone-300 hover:text-white hover:bg-stone-800 dark:text-stone-600 dark:hover:text-stone-900 dark:hover:bg-stone-200'
                          : 'text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800'
                      }`}
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Compact Table & Area Search */}
          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search table or area..."
              aria-label="Search tables"
              className="w-full pl-9 pr-8 py-2 text-xs font-medium rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:border-amber-600/80 dark:focus:border-amber-500 focus:ring-2 focus:ring-amber-600/10 transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear table search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Content: Refined Editorial Room / Area Sections with Minimal Architectural Table Cards */}
      {isLoading ? (
        <SkeletonCardGrid count={8} variant="table-tile" columnsClass="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4" />
      ) : allGroupedZones.length === 0 ? (
        <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
          <EmptyState
            title="No rooms or tables created yet"
            description="Start by creating a room or dining area (like Ground Floor, AC Hall, VIP Room, or Rooftop) and add tables inside it."
            action={
              canManageTables ? (
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setNewZoneName('');
                      setNewZoneDesc('');
                      setZoneFormError('');
                      setNewZoneModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold shadow-xs transition-colors"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Create First Area / Room
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddTableModal()}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Table
                  </button>
                </div>
              ) : undefined
            }
          />
        </div>
      ) : filteredGroupedZones.length === 0 ? (
        <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
          <EmptyState
            title="No matching tables found"
            description="Try clearing your search or switching back to All Areas."
            action={
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedZoneFilter('all');
                }}
                className="px-4 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
              >
                Reset Filters
              </button>
            }
          />
        </div>
      ) : (
        <div className="space-y-9">
          {filteredGroupedZones.map((group) => (
            <section key={group.zone?.id ?? group.name} className="space-y-4">
              {/* Area / Zone Section Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-200/70 dark:border-stone-800/80">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    aria-hidden="true"
                    className="w-9 h-9 rounded-xl bg-amber-50/90 dark:bg-amber-950/45 border border-amber-200/70 dark:border-amber-800/50 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0"
                  >
                    <Layers className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2.5 flex-wrap">
                      <h2 className="font-display text-[17px] font-bold tracking-tight text-stone-900 dark:text-stone-100">
                        {group.name}
                      </h2>
                      <div className="flex items-center gap-1.5 text-xs text-stone-400 dark:text-stone-500 tabular-nums">
                        <span>
                          {group.tables.length} table{group.tables.length === 1 ? '' : 's'}
                        </span>
                        <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                          ·
                        </span>
                        <span>{group.totalSeats} seats</span>
                      </div>
                    </div>
                    {group.description && (
                      <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 truncate">
                        {group.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                  {group.zone && (
                    <button
                      type="button"
                      onClick={() => handleOpenZoneQr(group.zone!)}
                      data-testid={`area-qr-btn-${group.zone.id}`}
                      aria-label={`Area QR for ${group.name}`}
                      className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-all whitespace-nowrap shadow-xs"
                    >
                      <QrCode className="w-3.5 h-3.5 shrink-0" />
                      <span>Area QR</span>
                    </button>
                  )}
                  {canManageTables && (
                    <button
                      type="button"
                      onClick={() => openAddTableModal(group.name)}
                      className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-white dark:bg-[#181F26] border border-stone-200/90 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 hover:border-stone-300 dark:hover:border-stone-600 transition-all whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0 text-stone-500 dark:text-stone-400" />
                      <span>Add Table</span>
                    </button>
                  )}
                  {canManageTables && group.zone && (
                    <div className="relative shrink-0" data-action-menu-root>
                      <button
                        type="button"
                        onClick={() => {
                          const key = `zone-${group.zone!.id}`;
                          setOpenMenuKey((cur) => (cur === key ? null : key));
                        }}
                        aria-label={`More actions for area ${group.name}`}
                        aria-haspopup="menu"
                        aria-expanded={openMenuKey === `zone-${group.zone.id}`}
                        data-testid={`area-menu-btn-${group.zone.id}`}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-transparent hover:bg-stone-200/60 dark:hover:bg-stone-800 text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 transition-colors"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>

                      {openMenuKey === `zone-${group.zone.id}` && (
                        <div
                          role="menu"
                          className="absolute right-0 mt-1.5 w-44 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] shadow-lg py-1 z-30"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuKey(null);
                              openManageZoneModal(group.zone!);
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 flex items-center gap-2"
                          >
                            <Pencil className="w-3.5 h-3.5 text-stone-500" />
                            <span>Edit Area</span>
                          </button>
                          <div className="my-1 border-t border-stone-100 dark:border-stone-800" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuKey(null);
                              setDeletingZone(group.zone!);
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete Area</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Minimal Architectural Table Cards Grid */}
              {group.tables.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-300/90 dark:border-stone-700 bg-white/60 dark:bg-[#181F26]/40 p-6 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="text-center sm:text-left">
                    <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                      {hasActiveSearch
                        ? `No matching tables in ${group.name}`
                        : `No individual tables in ${group.name} yet`}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                      Guests can scan the Area QR above and enter their table number, or add individual tables below.
                    </p>
                  </div>
                  {canManageTables && (
                    <button
                      type="button"
                      onClick={() => openAddTableModal(group.name)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 shadow-xs transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Table to {group.name}
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
                  {group.tables.map((table) => {
                    const displayName = formatTableDisplayName(table.tableNumber);

                    return (
                      <article
                        key={table.id}
                        className="group rounded-2xl border border-stone-200/75 dark:border-stone-800/90 bg-white dark:bg-[#181F26] p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-[0_1px_2px_rgba(0,0,0,0.025)] hover:shadow-[0_8px_24px_-8px_rgba(28,25,23,0.08)] dark:hover:shadow-[0_8px_24px_-8px_rgba(0,0,0,0.35)] hover:border-stone-300/80 dark:hover:border-stone-700 transition-all duration-200"
                      >
                        {/* Clean Top Identity Row */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="font-display text-[15px] font-bold tracking-tight text-stone-900 dark:text-stone-100 truncate">
                              {displayName}
                            </h3>
                            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-medium text-stone-500 dark:text-stone-400 tabular-nums">
                              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                <Users className="w-3 h-3 text-stone-400 dark:text-stone-500 shrink-0" />
                                {table.capacity} {table.capacity === 1 ? 'seat' : 'seats'}
                              </span>
                              <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                                ·
                              </span>
                              <span className="whitespace-nowrap">
                                {getTableShapeLabel(table.shape)}
                              </span>
                              {formatSeatingSidesSummary(table.shape) && (
                                <>
                                  <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
                                    ·
                                  </span>
                                  <span className="whitespace-nowrap">
                                    {formatSeatingSidesSummary(table.shape)}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          {canManageTables && (
                            <div className="relative shrink-0 -mr-1 -mt-1" data-action-menu-root>
                              <button
                                type="button"
                                onClick={() => {
                                  const key = `table-${table.id}`;
                                  setOpenMenuKey((cur) => (cur === key ? null : key));
                                }}
                                aria-label={`More actions for ${displayName}`}
                                aria-haspopup="menu"
                                aria-expanded={openMenuKey === `table-${table.id}`}
                                data-testid={`table-menu-btn-${table.id}`}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-stone-400 dark:text-stone-500 hover:text-stone-800 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>

                              {openMenuKey === `table-${table.id}` && (
                                <div
                                  role="menu"
                                  className="absolute right-0 mt-1 w-44 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] shadow-lg py-1 z-30"
                                >
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setOpenMenuKey(null);
                                      setDeletingTable(table);
                                    }}
                                    data-testid={`table-delete-menuitem-${table.id}`}
                                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Delete Table</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Subtle Dotted Architectural Table Blueprint Stage (click to view live seated guests) */}
                        <button
                          type="button"
                          onClick={() => setInspectingTable(table)}
                          aria-label={`View seated guests for ${displayName}`}
                          data-testid={`table-inspect-btn-${table.id}`}
                          className="w-full rounded-xl bg-stone-50/70 hover:bg-stone-100/80 dark:bg-stone-950/45 dark:hover:bg-stone-900/60 bg-[radial-gradient(#e7e5e4_1px,transparent_1px)] dark:bg-[radial-gradient(#2c2825_1px,transparent_1px)] [background-size:14px_14px] px-3 py-5 flex items-center justify-center min-h-[136px] overflow-hidden cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600/40"
                        >
                          <div className="transition-transform duration-200 ease-out group-hover:scale-[1.03]">
                            <TableVisual
                              shape={table.shape}
                              tableNumber={table.tableNumber}
                              capacity={table.capacity}
                              occupiedSeats={0}
                              tableStatus={
                                table.status === 'occupied' || (table.currentGuests || 0) > 0
                                  ? 'occupied'
                                  : table.status === 'needs_cleaning'
                                  ? 'needs_cleaning'
                                  : 'available'
                              }
                              size="card"
                            />
                          </div>
                        </button>

                        {/* Minimal Balanced Action Footer */}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenQr(table)}
                            aria-label={`Table QR for ${displayName}`}
                            data-testid={`table-qr-btn-${table.id}`}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-stone-200 text-white dark:text-stone-900 text-xs font-semibold transition-all whitespace-nowrap"
                          >
                            <QrCode className="w-3.5 h-3.5 shrink-0" />
                            <span>Table QR</span>
                          </button>

                          {canManageTables && (
                            <button
                              type="button"
                              onClick={() => openEditTableModal(table)}
                              aria-label={`Edit ${displayName}`}
                              title="Edit Table"
                              className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-stone-100/80 hover:bg-stone-200/70 dark:bg-stone-800/70 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200 text-xs font-semibold transition-all whitespace-nowrap"
                            >
                              <Pencil className="w-3.5 h-3.5 shrink-0 text-stone-500 dark:text-stone-400" />
                              <span>Edit</span>
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* QR Code & Standee Download Modal */}
      <ModalDialog
        open={Boolean(qrModal)}
        onClose={() => setQrModal(null)}
        title={
          qrModal?.mode === 'zone'
            ? `${qrModal.zone} · Area QR`
            : `${formatTableDisplayName(qrModal?.tableNumber || '')} · Table QR`
        }
        subtitle={
          qrModal
            ? qrModal.mode === 'zone'
              ? `Shared Area QR · ${qrModal.tableCount || 0} saved ${qrModal.tableCount === 1 ? 'table' : 'tables'} in this area`
              : `Direct Table QR · ${qrModal.zone} · ${qrModal.capacity} ${qrModal.capacity === 1 ? 'seat' : 'seats'}`
            : undefined
        }
        maxWidth="max-w-md"
      >
        {qrModal && (
          <div className="space-y-4">
            {/* Clear QR Type Indicator Banner (Area QR vs Table QR) */}
            <div
              data-testid="qr-modal-type-banner"
              className={`rounded-xl border p-3 flex items-start gap-2.5 ${
                qrModal.mode === 'zone'
                  ? 'bg-amber-50/85 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/70'
                  : 'bg-stone-100/80 dark:bg-stone-900/70 border-stone-200 dark:border-stone-700'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  qrModal.mode === 'zone'
                    ? 'bg-amber-700 text-white'
                    : 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900'
                }`}
              >
                {qrModal.mode === 'zone' ? (
                  <Layers className="w-4 h-4" />
                ) : (
                  <QrCode className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                  {qrModal.mode === 'zone'
                    ? `Shared Area QR (${qrModal.zone})`
                    : `Dedicated Table QR (${formatTableDisplayName(qrModal.tableNumber)})`}
                </div>
                <p className="text-[11px] text-stone-600 dark:text-stone-300 leading-relaxed mt-0.5">
                  {qrModal.mode === 'zone'
                    ? 'Works for all tables in this area. Guests scan and enter their table number before ordering.'
                    : 'Locked directly to this specific table. Orders automatically route to this table with zero extra step.'}
                </p>
              </div>
            </div>
            {/* Preview Style Switcher */}
            <div
              className="grid grid-cols-2 p-1 rounded-lg bg-stone-100 dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800"
              role="tablist"
              aria-label="QR preview format"
            >
              <button
                type="button"
                role="tab"
                aria-selected={qrPreviewTab === 'qr'}
                onClick={() => setQrPreviewTab('qr')}
                className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                  qrPreviewTab === 'qr'
                    ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
              >
                Plain QR Code
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={qrPreviewTab === 'standee'}
                onClick={() => setQrPreviewTab('standee')}
                className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                  qrPreviewTab === 'standee'
                    ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
              >
                QR Standee Design
              </button>
            </div>

            {/* Live Visual Preview */}
            <div className="flex items-center justify-center rounded-xl bg-stone-100/90 dark:bg-stone-950/70 border border-stone-200/90 dark:border-stone-800 p-4">
              {qrPreviewTab === 'qr' ? (
                <div className="p-3 bg-white rounded-xl border border-stone-200 shadow-xs">
                  <img
                    src={qrModal.plainQrUrl || qrModal.dataUrl}
                    alt={`Plain QR Code for ${formatTableDisplayName(qrModal.tableNumber)}`}
                    className="w-52 h-52 object-contain"
                  />
                </div>
              ) : (
                <img
                  src={qrModal.standeeUrl}
                  alt={`Designed QR Standee for ${formatTableDisplayName(qrModal.tableNumber)}`}
                  className="max-h-[340px] w-auto rounded-lg shadow-md border border-stone-200/80 dark:border-stone-800 object-contain"
                />
              )}
            </div>

            {/* Primary Two Download Options */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={downloadingVariant !== null}
                onClick={() => handleDownloadQr('qr')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-900 dark:text-stone-100 text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="w-4 h-4 shrink-0" />
                {downloadingVariant === 'qr' ? 'Downloading...' : 'Download QR Code'}
              </button>

              <button
                type="button"
                disabled={downloadingVariant !== null}
                onClick={() => handleDownloadQr('standee')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                {downloadingVariant === 'standee' ? 'Downloading...' : 'Download QR Standee'}
              </button>
            </div>

            {/* Subtle Secondary Menu Test Link */}
            <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2 text-xs">
              <span className="text-stone-500 dark:text-stone-400 font-mono-num truncate">
                {qrModal.qrToken}
              </span>
              <button
                type="button"
                onClick={() => {
                  setQrModal(null);
                  navigate(`/qr/${qrModal.qrToken}`);
                }}
                className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Live Menu
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Create New Area / Room Modal */}
      <ModalDialog
        open={newZoneModalOpen}
        onClose={() => !creatingZone && setNewZoneModalOpen(false)}
        title="Create Room or Dining Area"
        subtitle="Group tables by room, floor, cabin, hall, or outdoor section"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateZone} className="space-y-4">
          {zoneFormError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
              {zoneFormError}
            </div>
          )}

          <div>
            <label
              htmlFor="new-zone-name"
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
            >
              Room / Area Name
            </label>
            <input
              id="new-zone-name"
              required
              autoFocus
              value={newZoneName}
              onChange={(e) => setNewZoneName(e.target.value)}
              placeholder="e.g. Ground Floor, AC Hall, VIP Room, Rooftop"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
            />
          </div>

          <div>
            <label
              htmlFor="new-zone-desc"
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
            >
              Location Note <span className="text-stone-400 font-normal">(Optional)</span>
            </label>
            <input
              id="new-zone-desc"
              value={newZoneDesc}
              onChange={(e) => setNewZoneDesc(e.target.value)}
              placeholder="e.g. 1st Floor near window, Private family cabin"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
            />
          </div>

          <button
            type="submit"
            disabled={creatingZone}
            className="w-full py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-sm font-semibold"
          >
            {creatingZone ? 'Creating...' : 'Create Area / Room'}
          </button>
        </form>
      </ModalDialog>

      {/* Add / Edit Table Modal */}
      <ModalDialog
        open={tableModalOpen}
        onClose={() => !submittingTable && setTableModalOpen(false)}
        title={
          editingTable
            ? `Edit ${formatTableDisplayName(editingTable.tableNumber)}`
            : 'Add Dining Table'
        }
        subtitle={
          editingTable
            ? 'Customize table number, guest capacity, table style, and location'
            : 'Choose table style, enter number and seats, and preview seating live'
        }
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveTable} className="space-y-4">
          {tableFormError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
              {tableFormError}
            </div>
          )}

          {/* Live Interactive Table & Seat Dots Preview */}
          {(() => {
            const parsedPreviewSeats = Number.parseInt(tableCapacity.trim(), 10);
            const safePreviewSeats = Number.isFinite(parsedPreviewSeats)
              ? Math.max(1, Math.min(50, parsedPreviewSeats))
              : 4;
            const previewOccupied =
              previewOccupancyMode === 'empty'
                ? 0
                : previewOccupancyMode === 'full'
                ? safePreviewSeats
                : safePreviewSeats <= 1
                ? 1
                : Math.max(1, Math.floor(safePreviewSeats / 2));
            return (
              <div className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/90 dark:bg-stone-950/60 px-4 py-3.5 flex flex-col items-center gap-2.5">
                <div className="w-full flex items-center justify-between gap-2 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                  <span>Live Table Preview</span>
                  <span className="font-mono-num text-stone-700 dark:text-stone-200 font-semibold truncate">
                    {normalizedTableInput ? `Table ${normalizedTableInput}` : 'New Table'} ·{' '}
                    {safePreviewSeats} {safePreviewSeats === 1 ? 'seat' : 'seats'} ·{' '}
                    {getTableShapeLabel(tableShape)}
                  </span>
                </div>
                <TableVisual
                  shape={tableShape}
                  sides={tableSeatSides}
                  tableNumber={normalizedTableInput || '?'}
                  capacity={safePreviewSeats}
                  occupiedSeats={previewOccupied}
                  size="preview"
                />
                <div className="w-full flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <div className="flex items-center gap-3 text-[11px] text-stone-500 dark:text-stone-400">
                    <span className="inline-flex items-center gap-1">
                      <svg viewBox="0 0 18 16" className="w-3.5 h-3 shrink-0" aria-hidden="true">
                        <path
                          d="M 2 9 C 2.5 13 5.5 14.5 9 14.5 C 12.5 14.5 15.5 13 16 9"
                          fill="none"
                          className="stroke-amber-700 dark:stroke-amber-400"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                        />
                        <rect
                          x="4"
                          y="6.2"
                          width="10"
                          height="5.2"
                          rx="2.6"
                          className="fill-stone-700 dark:fill-slate-300"
                        />
                        <circle
                          cx="9"
                          cy="5.2"
                          r="3"
                          className="fill-stone-900 dark:fill-stone-800 stroke-[#E4C2A2] dark:stroke-[#E8CCB0]"
                          strokeWidth="0.9"
                        />
                      </svg>
                      <span>Seated</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <svg viewBox="0 0 18 16" className="w-3.5 h-3 shrink-0" aria-hidden="true">
                        <rect
                          x="3.5"
                          y="3"
                          width="11"
                          height="8"
                          rx="2.2"
                          className="fill-stone-100 stroke-stone-300 dark:fill-slate-800 dark:stroke-slate-500"
                          strokeWidth="1.2"
                        />
                        <path
                          d="M 2 9.5 C 2.5 13.2 5.5 14.5 9 14.5 C 12.5 14.5 15.5 13.2 16 9.5"
                          fill="none"
                          className="stroke-stone-400 dark:stroke-slate-500"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                        />
                      </svg>
                      <span>Empty</span>
                    </span>
                  </div>
                  <div className="inline-flex items-center rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 p-0.5 text-[10.5px] font-semibold">
                    {(['empty', 'mixed', 'full'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setPreviewOccupancyMode(mode)}
                        className={`px-2 py-0.5 rounded-md capitalize transition-colors ${
                          previewOccupancyMode === mode
                            ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                            : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 1. Table Number & Number of Seats */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="table-num-input"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
              >
                Table Number
              </label>
              <input
                id="table-num-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                required
                autoFocus
                value={tableNumber}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/\D+/g, '').slice(0, 4);
                  setTableNumber(digitsOnly);
                  setTableFormError('');
                }}
                placeholder="e.g. 1, 2, 3, 10"
                className={`w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg border bg-white dark:bg-stone-900 ${
                  isDuplicateInput
                    ? 'border-red-400 dark:border-red-700 focus:outline-none focus:border-red-500'
                    : 'border-stone-200 dark:border-stone-700'
                }`}
              />
              {isDuplicateInput ? (
                <p className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400">
                  Table {normalizedTableInput} already exists.
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-stone-400 dark:text-stone-500">
                  Numbers only (1–9999), unique
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="table-cap-input"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
              >
                Number of Seats
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Decrease seats"
                  onClick={() => {
                    const current = Number.parseInt(tableCapacity, 10) || 4;
                    setTableCapacity(String(Math.max(1, current - 1)));
                    setTableFormError('');
                  }}
                  className="w-10 h-[42px] shrink-0 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 text-base font-semibold transition-colors"
                >
                  −
                </button>
                <input
                  id="table-cap-input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={50}
                  required
                  value={tableCapacity}
                  onChange={(e) => {
                    setTableCapacity(e.target.value);
                    setTableFormError('');
                  }}
                  placeholder="4"
                  className="w-full min-w-0 px-3 py-2.5 text-center text-sm font-mono-num font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
                <button
                  type="button"
                  aria-label="Increase seats"
                  onClick={() => {
                    const current = Number.parseInt(tableCapacity, 10) || 4;
                    setTableCapacity(String(Math.min(50, current + 1)));
                    setTableFormError('');
                  }}
                  className="w-10 h-[42px] shrink-0 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 text-base font-semibold transition-colors"
                >
                  +
                </button>
              </div>
              <p className="mt-1 text-[11px] text-stone-400 dark:text-stone-500">
                1 to 50 guests
              </p>
            </div>
          </div>

          {/* 2. Table Shape / Style Selector & Active Seating Sides */}
          <div className="space-y-3">
            <div>
              <span className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                Table Shape &amp; Style
              </span>
              <TableShapePicker
                value={tableShape}
                onChange={(nextShape) => {
                  setTableShape(nextShape);
                  if (nextShape === 'square' || nextShape === 'rectangle') {
                    // Preserve chosen sides when switching between Square and Rectangle; reset if empty
                    if (
                      !tableSeatSides.top &&
                      !tableSeatSides.bottom &&
                      !tableSeatSides.left &&
                      !tableSeatSides.right
                    ) {
                      setTableSeatSides({ ...ALL_SEAT_SIDES });
                    }
                  }
                }}
              />
            </div>

            <TableSeatingSidesPicker
              shape={tableShape}
              sides={tableSeatSides}
              onChange={setTableSeatSides}
            />
          </div>

          {/* 3. Location / Room / Area (Select Dropdown Only) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="table-zone-select"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Location / Room / Area
              </label>
              {allGroupedZones.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTableModalOpen(false);
                    setNewZoneName('');
                    setNewZoneDesc('');
                    setZoneFormError('');
                    setNewZoneModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Area
                </button>
              )}
            </div>

            {allGroupedZones.length === 0 ? (
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900/60">
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  No locations created yet
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setTableModalOpen(false);
                    setNewZoneName('');
                    setNewZoneDesc('');
                    setZoneFormError('');
                    setNewZoneModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Area
                </button>
              </div>
            ) : (
              <CustomSelect
                id="table-zone-select"
                ariaLabel="Table area"
                value={tableZone}
                onChange={(val) => {
                  setTableZone(val);
                  setTableFormError('');
                }}
                placeholder="Select location..."
                options={allGroupedZones.map((g) => ({
                  value: g.name,
                  label: g.name,
                }))}
              />
            )}
          </div>

          <button
            type="submit"
            disabled={submittingTable || isDuplicateInput}
            className="w-full py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-sm font-semibold"
          >
            {submittingTable
              ? editingTable
                ? 'Saving Changes...'
                : 'Creating Table...'
              : editingTable
              ? 'Save Table Changes'
              : 'Create Table & QR Code'}
          </button>
        </form>
      </ModalDialog>

      {/* Manage Area / Room Modal (Rename + Delete) */}
      <ModalDialog
        open={Boolean(managingZone)}
        onClose={() => !savingZoneChanges && setManagingZone(null)}
        title="Manage Area / Room"
        subtitle={
          managingZone
            ? `${
                tables.filter(
                  (t) => t.zone.trim().toLowerCase() === managingZone.name.trim().toLowerCase()
                ).length
              } tables in this area`
            : undefined
        }
        maxWidth="max-w-md"
      >
        {managingZone && (
          <div className="space-y-5">
            {manageZoneError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                {manageZoneError}
              </div>
            )}

            <form onSubmit={handleSaveZoneChanges} className="space-y-3">
              <div>
                <label
                  htmlFor="rename-zone-input"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
                >
                  Room / Area Name
                </label>
                <input
                  id="rename-zone-input"
                  required
                  value={renameZoneName}
                  onChange={(e) => setRenameZoneName(e.target.value)}
                  placeholder="Enter room or area name"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
              <div>
                <label
                  htmlFor="rename-zone-desc"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
                >
                  Location Note <span className="text-stone-400 font-normal">(Optional)</span>
                </label>
                <input
                  id="rename-zone-desc"
                  value={renameZoneDesc}
                  onChange={(e) => setRenameZoneDesc(e.target.value)}
                  placeholder="e.g. Ground Floor, Private AC room"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
              <button
                type="submit"
                disabled={savingZoneChanges || !renameZoneName.trim()}
                className="w-full py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {savingZoneChanges ? 'Saving...' : 'Save Changes'}
              </button>
            </form>

            {/* Danger Zone */}
            {(() => {
              const countInZone = tables.filter(
                (t) => t.zone.trim().toLowerCase() === managingZone.name.trim().toLowerCase()
              ).length;
              return (
                <div className="p-3.5 rounded-xl border border-red-200/80 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 space-y-2.5">
                  <div>
                    <div className="text-xs font-semibold text-red-800 dark:text-red-300">
                      Delete Area / Room
                    </div>
                    <p className="text-xs text-red-700/80 dark:text-red-400/90 mt-0.5 leading-relaxed">
                      {countInZone > 0 ? (
                        <>
                          Deleting this area will also permanently delete all{' '}
                          <span className="font-semibold">
                            {countInZone} table{countInZone === 1 ? '' : 's'}
                          </span>{' '}
                          inside it.
                        </>
                      ) : (
                        'Permanently remove this empty room or area.'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeletingZone(managingZone)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {countInZone > 0 ? 'Delete Area & All Tables' : 'Delete Area'}
                  </button>
                </div>
              );
            })()}
          </div>
        )}
      </ModalDialog>

      {/* Delete Area Confirmation Modal */}
      <ModalDialog
        open={Boolean(deletingZone)}
        onClose={() => !deletingZoneInFlight && setDeletingZone(null)}
        title="Delete Area / Room"
        maxWidth="max-w-sm"
      >
        {deletingZone &&
          (() => {
            const countInZone = tables.filter(
              (t) => t.zone.trim().toLowerCase() === deletingZone.name.trim().toLowerCase()
            ).length;
            return (
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 flex items-center justify-center shrink-0 text-red-700 dark:text-red-400">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                    Are you sure you want to delete{' '}
                    <span className="font-semibold text-stone-900 dark:text-stone-100">
                      {deletingZone.name}
                    </span>
                    ?{' '}
                    {countInZone > 0 ? (
                      <>
                        All{' '}
                        <span className="font-semibold text-red-700 dark:text-red-400">
                          {countInZone} table{countInZone === 1 ? '' : 's'}
                        </span>{' '}
                        inside this area will also be permanently deleted.
                      </>
                    ) : (
                      'This room/area will be permanently removed.'
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={deletingZoneInFlight}
                    onClick={() => setDeletingZone(null)}
                    className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deletingZoneInFlight}
                    onClick={handleConfirmDeleteZone}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {deletingZoneInFlight
                      ? 'Deleting...'
                      : countInZone > 0
                      ? 'Delete Area & Tables'
                      : 'Delete Area'}
                  </button>
                </div>
              </div>
            );
          })()}
      </ModalDialog>

      {/* Delete Table Confirmation Modal */}
      <ModalDialog
        open={Boolean(deletingTable)}
        onClose={() => !deletingTableInFlight && setDeletingTable(null)}
        title="Delete Dining Table"
        maxWidth="max-w-sm"
      >
        {deletingTable && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 flex items-center justify-center shrink-0 text-red-700 dark:text-red-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                Are you sure you want to delete{' '}
                <span className="font-semibold text-stone-900 dark:text-stone-100">
                  {formatTableDisplayName(deletingTable.tableNumber)}
                </span>{' '}
                from <span className="font-medium">{deletingTable.zone}</span>? Its QR code will
                stop working immediately.
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingTableInFlight}
                onClick={() => setDeletingTable(null)}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingTableInFlight}
                onClick={handleConfirmDeleteTable}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white text-xs font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingTableInFlight ? 'Deleting...' : 'Delete Table'}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Inspect Table Modal (shows live seated guests count on click) */}
      <ModalDialog
        open={Boolean(inspectingTable)}
        onClose={() => setInspectingTable(null)}
        title={inspectingTable ? formatTableDisplayName(inspectingTable.tableNumber) : 'Table Details'}
        subtitle={inspectingTable ? inspectingTable.zone : undefined}
        maxWidth="max-w-md"
      >
        {inspectingTable && (() => {
          const liveGuests =
            inspectingTable.status === 'occupied'
              ? Math.max(0, inspectingTable.currentGuests || 0)
              : 0;
          const cap = Math.max(1, inspectingTable.capacity || 4);
          const displayStatus =
            inspectingTable.status === 'occupied'
              ? 'Occupied'
              : inspectingTable.status === 'needs_cleaning'
              ? 'Needs Cleaning'
              : inspectingTable.status === 'reserved'
              ? 'Reserved'
              : 'Available';
          const statusClass =
            inspectingTable.status === 'occupied'
              ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
              : inspectingTable.status === 'needs_cleaning'
              ? 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800'
              : inspectingTable.status === 'reserved'
              ? 'bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800'
              : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';

          return (
            <div className="space-y-4">
              <div className="rounded-xl bg-stone-50/70 dark:bg-stone-950/45 bg-[radial-gradient(#e7e5e4_1px,transparent_1px)] dark:bg-[radial-gradient(#2c2825_1px,transparent_1px)] [background-size:14px_14px] px-4 py-6 flex items-center justify-center">
                <TableVisual
                  shape={inspectingTable.shape}
                  tableNumber={inspectingTable.tableNumber}
                  capacity={cap}
                  occupiedSeats={liveGuests}
                  tableStatus={inspectingTable.status}
                  size="preview"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141A21] p-3">
                  <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                    Currently Seated
                  </div>
                  <div className="mt-1 text-lg font-bold font-mono-num text-stone-900 dark:text-stone-100">
                    {liveGuests} <span className="text-xs font-medium text-stone-400">/ {cap}</span>
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                    {liveGuests === 0
                      ? 'Table is currently empty'
                      : `${liveGuests} guest${liveGuests === 1 ? '' : 's'} seated now`}
                  </div>
                </div>

                <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141A21] p-3">
                  <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                    Current Status
                  </div>
                  <div className="mt-1.5">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold ${statusClass}`}>
                      {displayStatus}
                    </span>
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-1.5">
                    Capacity: {cap} seats
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => {
                    const target = inspectingTable;
                    setInspectingTable(null);
                    handleOpenQr(target);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-stone-200 text-white dark:text-stone-900 text-xs font-semibold"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Table QR</span>
                </button>
                {canManageTables && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = inspectingTable;
                      setInspectingTable(null);
                      openEditTableModal(target);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-200"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit Table</span>
                  </button>
                )}
              </div>
            </div>
          );
        })()}
      </ModalDialog>
    </div>
  );
}
