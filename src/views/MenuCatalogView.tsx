import React, { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Layers,
  Camera,
  Upload,
  Trash2,
  Check,
  X,
  Pencil,
  Search,
  Clock,
  AlertTriangle,
  Eye,
  EyeOff,
  Snowflake,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { compressDishImageFile } from '../lib/image-upload';
import {
  addonsToDrafts,
  buildAddonsPayloadFromDrafts,
  buildVariantsPayloadFromDrafts,
  createStarterAddonDrafts,
  createStarterVariantDrafts,
  formatAddonSummary,
  formatVariantPriceSummary,
  resolveBasePriceFromDrafts,
  resolveDishCardPricing,
  variantsToPriceDrafts,
  type AddonDraft,
  type VariantPriceDraft,
} from '../lib/menu-variants';
import { AddonsEditor } from '../components/menu/AddonsEditor';
import { CategoryTabsBar } from '../components/menu/CategoryTabsBar';
import { MultiPriceVariantEditor } from '../components/menu/MultiPriceVariantEditor';
import { SpecialOfferEditor } from '../components/menu/SpecialOfferEditor';
import { CustomSelect } from '../components/ui/CustomSelect';
import { useAppStore } from '../store/useAppStore';
import {
  DataPanel,
  DietaryMark,
  DishImage,
  EmptyState,
  ModalDialog,
  PageHeader,
} from '../components/ui/Primitives';
import { SkeletonCardGrid } from '../components/ui/Skeletons';
import { userHasAnyPermission, userHasPermission } from '../lib/team-roles';
import type { MenuCategory, MenuItem } from '../types/restaurant';

type DietaryType = 'veg' | 'non_veg' | 'vegan' | 'egg';

export function MenuCatalogView({
  userRole = 'owner',
  userPermissions,
}: {
  userRole?: string;
  userPermissions?: string[] | null;
}) {
  const queryClient = useQueryClient();
  const { activeTenantId, addToast } = useAppStore();
  const canManageMenu = userHasPermission(userRole, userPermissions, 'menu:manage');
  const canToggleAvailability = userHasAnyPermission(userRole, userPermissions, [
    'menu:availability',
    'menu:manage',
  ]);

  const [selectedCat, setSelectedCat] = useState<number | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dietFilter, setDietFilter] = useState<'all' | DietaryType>('all');

  // Modals
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<MenuItem | null>(null);
  const [deletingInFlight, setDeletingInFlight] = useState(false);
  const [addCatOpen, setAddCatOpen] = useState(false);

  // Category Management (Rename, Enable/Disable, Cascade Delete)
  const [managingCat, setManagingCat] = useState<MenuCategory | null>(null);
  const [renameCatValue, setRenameCatValue] = useState('');
  const [savingCatChanges, setSavingCatChanges] = useState(false);
  const [togglingCatId, setTogglingCatId] = useState<number | null>(null);
  const [deletingCat, setDeletingCat] = useState<MenuCategory | null>(null);
  const [deletingCatInFlight, setDeletingCatInFlight] = useState(false);

  // Top-level Create Category modal
  const [catName, setCatName] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  // Inline "+ Add New Category" inside Add / Edit Menu Item modal
  const [inlineCatOpen, setInlineCatOpen] = useState(false);
  const [inlineCatName, setInlineCatName] = useState('');
  const [savingInlineCat, setSavingInlineCat] = useState(false);

  // Dish Form (shared cleanly between Add & Edit)
  const [itemName, setItemName] = useState('');
  const [itemCatId, setItemCatId] = useState<number | ''>('');
  const [itemPrice, setItemPrice] = useState('325');
  const [itemDiet, setItemDiet] = useState<DietaryType>('veg');
  const [itemDesc, setItemDesc] = useState('');
  const [itemPrepMins, setItemPrepMins] = useState('15');
  const [noCookingRequired, setNoCookingRequired] = useState(false);
  const [itemImageUrl, setItemImageUrl] = useState('');
  const [specialOfferEnabled, setSpecialOfferEnabled] = useState(false);
  const [itemOfferPrice, setItemOfferPrice] = useState('');
  const [multiPriceEnabled, setMultiPriceEnabled] = useState(false);
  const [variantDrafts, setVariantDrafts] = useState<VariantPriceDraft[]>([]);
  const [addonsEnabled, setAddonsEnabled] = useState(false);
  const [addonDrafts, setAddonDrafts] = useState<AddonDraft[]>([]);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [submittingDish, setSubmittingDish] = useState(false);
  const [dishFormError, setDishFormError] = useState('');

  const dishPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const { data, isLoading } = useQuery<{ categories: MenuCategory[]; items: MenuItem[] }>({
    queryKey: ['menu', activeTenantId],
    queryFn: () => apiFetch('/api/menu'),
  });

  const categories = data?.categories || [];
  const allItems = data?.items || [];

  const categoryById = useMemo(() => {
    const map = new Map<number, MenuCategory>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const categoryMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const activeSelectedCategory = useMemo(
    () => (selectedCat === 'all' ? null : categoryById.get(selectedCat) || null),
    [selectedCat, categoryById]
  );

  const categoryItemCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const item of allItems) {
      counts.set(item.categoryId, (counts.get(item.categoryId) || 0) + 1);
    }
    return counts;
  }, [allItems]);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allItems.filter((item) => {
      if (selectedCat !== 'all' && item.categoryId !== selectedCat) return false;
      if (dietFilter !== 'all' && item.dietaryType !== dietFilter) return false;
      if (q) {
        const hay = `${item.name} ${item.description || ''} ${categoryMap.get(item.categoryId) || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allItems, selectedCat, dietFilter, searchQuery, categoryMap]);

  function openAddItemModal() {
    setEditingItem(null);
    setItemName('');
    setItemCatId(selectedCat !== 'all' ? selectedCat : '');
    setItemPrice('325');
    setItemDiet('veg');
    setItemDesc('');
    setItemPrepMins('15');
    setNoCookingRequired(false);
    setItemImageUrl('');
    setSpecialOfferEnabled(false);
    setItemOfferPrice('');
    setMultiPriceEnabled(false);
    setVariantDrafts([]);
    setAddonsEnabled(false);
    setAddonDrafts([]);
    setDishFormError('');
    setInlineCatOpen(false);
    setInlineCatName('');
    setItemModalOpen(true);
  }

  function openEditItemModal(item: MenuItem) {
    setEditingItem(item);
    setItemName(item.name);
    setItemCatId(item.categoryId);
    setItemPrice(String(item.priceInr));
    setItemDiet((item.dietaryType as DietaryType) || 'veg');
    setItemDesc(item.description || '');
    const isNonCooked = item.requiresCooking === false;
    setNoCookingRequired(isNonCooked);
    setItemPrepMins(isNonCooked ? '0' : String(item.prepTimeMins || 15));
    setItemImageUrl(item.imageUrl || '');
    const existingVariants = Array.isArray(item.variantsJson) ? item.variantsJson : [];
    const hasVariants = existingVariants.length > 0;
    const hasVariantOffer = existingVariants.some(
      (v) => typeof v.offerPrice === 'number' && Number.isFinite(v.offerPrice) && v.offerPrice > 0
    );
    const hasSingleOffer =
      !hasVariants &&
      typeof item.offerPriceInr === 'number' &&
      Number.isFinite(item.offerPriceInr) &&
      item.offerPriceInr > 0 &&
      item.offerPriceInr < item.priceInr;
    setSpecialOfferEnabled(hasVariants ? hasVariantOffer : hasSingleOffer);
    setItemOfferPrice(hasSingleOffer ? String(item.offerPriceInr) : '');
    setMultiPriceEnabled(hasVariants);
    setVariantDrafts(hasVariants ? variantsToPriceDrafts(item.priceInr, existingVariants) : []);
    const existingAddons = Array.isArray(item.addonsJson) ? item.addonsJson : [];
    setAddonsEnabled(existingAddons.length > 0);
    setAddonDrafts(existingAddons.length > 0 ? addonsToDrafts(existingAddons) : []);
    setDishFormError('');
    setInlineCatOpen(false);
    setInlineCatName('');
    setItemModalOpen(true);
  }

  function closeItemModal() {
    setItemModalOpen(false);
    setEditingItem(null);
    setNoCookingRequired(false);
    setSpecialOfferEnabled(false);
    setItemOfferPrice('');
    setMultiPriceEnabled(false);
    setVariantDrafts([]);
    setAddonsEnabled(false);
    setAddonDrafts([]);
    setInlineCatOpen(false);
    setInlineCatName('');
    setDishFormError('');
  }

  function handleToggleSpecialOffer(checked: boolean) {
    setSpecialOfferEnabled(checked);
    setDishFormError('');
  }

  function handleToggleMultiPrice(checked: boolean) {
    setMultiPriceEnabled(checked);
    setDishFormError('');
    if (checked && variantDrafts.length === 0) {
      setVariantDrafts(createStarterVariantDrafts());
    }
  }

  function handleToggleAddons(checked: boolean) {
    setAddonsEnabled(checked);
    setDishFormError('');
    if (checked && addonDrafts.length === 0) {
      setAddonDrafts(createStarterAddonDrafts());
    }
  }

  async function handleAvailabilityChange(item: MenuItem, availabilityStatus: string) {
    try {
      await apiFetch(`/api/menu/items/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ availabilityStatus }),
      });
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      addToast({
        type: 'success',
        title: `${item.name} updated`,
        description: `Status set to ${availabilityStatus.replace(/_/g, ' ')}.`,
      });
    } catch (err: unknown) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'Update failed' });
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = catName.trim();
    if (!trimmed) return;
    setSavingCat(true);
    try {
      const created = await apiFetch<MenuCategory>('/api/menu/categories', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed }),
      });
      queryClient.setQueryData<{ categories: MenuCategory[]; items: MenuItem[] }>(
        ['menu', activeTenantId],
        (prev) =>
          prev
            ? { ...prev, categories: [...prev.categories, created] }
            : { categories: [created], items: [] }
      );
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      setAddCatOpen(false);
      setCatName('');
      addToast({ type: 'success', title: `Category "${created.name}" created` });
    } catch (err: unknown) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'Failed to create category' });
    } finally {
      setSavingCat(false);
    }
  }

  function openManageCategoryModal(category: MenuCategory) {
    setManagingCat(category);
    setRenameCatValue(category.name);
  }

  async function handleRenameCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!managingCat) return;
    const trimmed = renameCatValue.trim();
    if (!trimmed) return;
    setSavingCatChanges(true);
    try {
      const updated = await apiFetch<MenuCategory>(`/api/menu/categories/${managingCat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: trimmed }),
      });
      setManagingCat(updated);
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      addToast({
        type: 'success',
        title: `Category renamed to "${updated.name}"`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Failed to rename category',
      });
    } finally {
      setSavingCatChanges(false);
    }
  }

  async function handleToggleCategoryActive(category: MenuCategory) {
    const nextActive = !category.isActive;
    setTogglingCatId(category.id);
    try {
      const updated = await apiFetch<MenuCategory>(`/api/menu/categories/${category.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextActive }),
      });
      if (managingCat?.id === updated.id) {
        setManagingCat(updated);
      }
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      addToast({
        type: 'success',
        title: nextActive
          ? `"${updated.name}" is now active`
          : `"${updated.name}" marked unavailable`,
        description: nextActive
          ? 'All dishes in this category are visible again on POS & guest menus.'
          : 'This category and all dishes inside it are hidden from POS & guest menus.',
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Failed to update category status',
      });
    } finally {
      setTogglingCatId(null);
    }
  }

  async function handleConfirmDeleteCategory() {
    if (!deletingCat) return;
    setDeletingCatInFlight(true);
    try {
      const result = await apiFetch<{ ok: boolean; id: number; deletedItemsCount: number }>(
        `/api/menu/categories/${deletingCat.id}`,
        { method: 'DELETE' }
      );
      const deletedName = deletingCat.name;
      if (selectedCat === deletingCat.id) setSelectedCat('all');
      if (managingCat?.id === deletingCat.id) setManagingCat(null);
      setDeletingCat(null);
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      addToast({
        type: 'success',
        title: `Category "${deletedName}" deleted`,
        description:
          result.deletedItemsCount > 0
            ? `${result.deletedItemsCount} dish${result.deletedItemsCount === 1 ? '' : 'es'} under this category were also removed.`
            : 'Category removed from your menu catalog.',
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Unable to delete category',
      });
    } finally {
      setDeletingCatInFlight(false);
    }
  }

  async function handleInlineCreateCategory() {
    const trimmed = inlineCatName.trim();
    if (!trimmed) {
      setDishFormError('Enter a category name before saving.');
      return;
    }
    setSavingInlineCat(true);
    setDishFormError('');
    try {
      const created = await apiFetch<MenuCategory>('/api/menu/categories', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed }),
      });
      queryClient.setQueryData<{ categories: MenuCategory[]; items: MenuItem[] }>(
        ['menu', activeTenantId],
        (prev) =>
          prev
            ? { ...prev, categories: [...prev.categories, created] }
            : { categories: [created], items: [] }
      );
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      setItemCatId(created.id);
      setInlineCatName('');
      setInlineCatOpen(false);
      addToast({
        type: 'success',
        title: `Category "${created.name}" added`,
        description: 'Selected automatically for this dish.',
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create category';
      setDishFormError(message);
      addToast({ type: 'error', title: message });
    } finally {
      setSavingInlineCat(false);
    }
  }

  async function handleDishPhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setProcessingPhoto(true);
    setDishFormError('');
    try {
      const dataUrl = await compressDishImageFile(file);
      setItemImageUrl(dataUrl);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not process dish photo.';
      setDishFormError(message);
      addToast({ type: 'error', title: message });
    } finally {
      setProcessingPhoto(false);
    }
  }

  async function handleSaveDish(e: React.FormEvent) {
    e.preventDefault();
    setDishFormError('');

    const trimmedName = itemName.trim();
    if (!trimmedName) {
      setDishFormError('Please enter a dish name.');
      return;
    }

    const selectedCategoryId = Number(itemCatId);
    if (!selectedCategoryId || !categories.some((c) => c.id === selectedCategoryId)) {
      const msg =
        categories.length === 0
          ? 'Please tap + Add New Category first before publishing a dish.'
          : 'Please select a category or tap + to add a new one.';
      setDishFormError(msg);
      addToast({ type: 'error', title: msg });
      return;
    }

    const parsedPrice = Number(itemPrice);
    const variantsResult = buildVariantsPayloadFromDrafts(
      multiPriceEnabled,
      parsedPrice,
      variantDrafts,
      specialOfferEnabled,
      itemOfferPrice
    );
    if ('error' in variantsResult) {
      setDishFormError(variantsResult.error);
      return;
    }

    const addonsResult = buildAddonsPayloadFromDrafts(addonsEnabled, addonDrafts);
    if ('error' in addonsResult) {
      setDishFormError(addonsResult.error);
      return;
    }

    setSubmittingDish(true);
    try {
      const payload = {
        categoryId: selectedCategoryId,
        name: trimmedName,
        description: itemDesc.trim(),
        priceInr: variantsResult.basePriceInr,
        offerPriceInr: variantsResult.offerPriceInr,
        dietaryType: itemDiet,
        prepTimeMins: noCookingRequired ? 0 : Math.max(1, Number(itemPrepMins) || 15),
        requiresCooking: !noCookingRequired,
        variantsJson: variantsResult.variantsJson,
        addonsJson: addonsResult.addonsJson,
        imageUrl: itemImageUrl,
      };

      if (editingItem) {
        const updated = await apiFetch<MenuItem>(`/api/menu/items/${editingItem.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        queryClient.setQueryData<{ categories: MenuCategory[]; items: MenuItem[] }>(
          ['menu', activeTenantId],
          (prev) =>
            prev
              ? {
                  ...prev,
                  items: prev.items.map((it) => (it.id === updated.id ? updated : it)),
                }
              : prev
        );
        addToast({
          type: 'success',
          title: `"${trimmedName}" updated`,
          description: 'Changes are live across POS and QR menus.',
        });
      } else {
        const created = await apiFetch<MenuItem>('/api/menu/items', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        queryClient.setQueryData<{ categories: MenuCategory[]; items: MenuItem[] }>(
          ['menu', activeTenantId],
          (prev) =>
            prev
              ? {
                  ...prev,
                  items: [...prev.items, created],
                }
              : prev
        );
        addToast({ type: 'success', title: `"${trimmedName}" published to menu` });
      }

      queryClient.invalidateQueries({ queryKey: ['menu'] });
      closeItemModal();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to save dish';
      setDishFormError(message);
      addToast({ type: 'error', title: message });
    } finally {
      setSubmittingDish(false);
    }
  }

  async function handleConfirmDeleteDish() {
    if (!deletingItem) return;
    setDeletingInFlight(true);
    try {
      await apiFetch(`/api/menu/items/${deletingItem.id}`, { method: 'DELETE' });
      const deletedName = deletingItem.name;
      setDeletingItem(null);
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      addToast({
        type: 'success',
        title: `"${deletedName}" deleted`,
        description: 'Removed from your active menu catalog.',
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Failed to delete menu item',
      });
    } finally {
      setDeletingInFlight(false);
    }
  }

  const availableCount = useMemo(
    () => allItems.filter((i) => i.availabilityStatus === 'available').length,
    [allItems]
  );
  const offersCount = useMemo(
    () => allItems.filter((i) => typeof i.offerPriceInr === 'number' && i.offerPriceInr > 0 && i.offerPriceInr < i.priceInr).length,
    [allItems]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Menu Catalog"
        description={
          canManageMenu
            ? 'Organize your categories, upload food photos, edit pricing, and control live dish availability.'
            : canToggleAvailability
            ? 'Update live dish availability (Available / Out of Stock) for kitchen and guest menus.'
            : 'Browse categories, pricing, and live dish availability.'
        }
        actions={
          canManageMenu ? (
            <>
              <button
                type="button"
                onClick={() => setAddCatOpen(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-stone-200/90 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap shadow-[0_1px_2px_rgba(0,0,0,0.02)] transition-colors cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 text-stone-400" />
                New Category
              </button>
              <button
                type="button"
                onClick={openAddItemModal}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-amber-700 hover:bg-amber-800 active:scale-[0.98] text-white text-xs font-semibold whitespace-nowrap shadow-xs transition-all cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Menu Item
              </button>
            </>
          ) : undefined
        }
      />

      {/* Minimal Catalog KPI Strip */}
      {allItems.length > 0 && (
        <section
          aria-label="Menu catalog summary"
          className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-stone-100 dark:divide-stone-800 overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
        >
          <div className="px-5 py-3.5 border-r lg:border-r-0 border-stone-100 dark:border-stone-800">
            <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400">
              Total Dishes
            </div>
            <div className="mt-1 text-[22px] leading-tight font-semibold tracking-tight font-mono-num tabular-nums text-stone-900 dark:text-stone-100">
              {allItems.length}
            </div>
            <div className="mt-0.5 text-[11px] text-stone-400 dark:text-stone-500">
              Across all menus
            </div>
          </div>

          <div className="px-5 py-3.5">
            <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400">
              Categories
            </div>
            <div className="mt-1 text-[22px] leading-tight font-semibold tracking-tight font-mono-num tabular-nums text-stone-900 dark:text-stone-100">
              {categories.length}
            </div>
            <div className="mt-0.5 text-[11px] text-stone-400 dark:text-stone-500">
              {categories.filter((c) => c.isActive !== false).length} active live
            </div>
          </div>

          <div className="px-5 py-3.5 border-r lg:border-r-0 border-stone-100 dark:border-stone-800">
            <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400">
              Available Live
            </div>
            <div className="mt-1 text-[22px] leading-tight font-semibold tracking-tight font-mono-num tabular-nums text-emerald-700 dark:text-emerald-400">
              {availableCount}
            </div>
            <div className="mt-0.5 text-[11px] text-stone-400 dark:text-stone-500">
              {allItems.length - availableCount} paused or hidden
            </div>
          </div>

          <div className="px-5 py-3.5">
            <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400">
              Special Offers
            </div>
            <div className="mt-1 text-[22px] leading-tight font-semibold tracking-tight font-mono-num tabular-nums text-amber-700 dark:text-amber-400">
              {offersCount}
            </div>
            <div className="mt-0.5 text-[11px] text-stone-400 dark:text-stone-500">
              Discounted items
            </div>
          </div>
        </section>
      )}

      {/* Category Filter Bar */}
      <CategoryTabsBar
        categories={categories}
        selectedCat={selectedCat}
        totalItemsCount={allItems.length}
        categoryItemCounts={categoryItemCounts}
        onSelectCategory={setSelectedCat}
        onManageCategory={canManageMenu ? openManageCategoryModal : undefined}
      />

      {/* Selected Category Quick Management Bar */}
      {canManageMenu && activeSelectedCategory && (
        <div
          className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            activeSelectedCategory.isActive === false
              ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/60'
              : 'bg-white dark:bg-[#181F26] border-stone-200 dark:border-stone-800'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                {activeSelectedCategory.name}
              </span>
              <span
                className={`text-[11px] font-medium ${
                  activeSelectedCategory.isActive === false
                    ? 'text-amber-800 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {activeSelectedCategory.isActive === false ? '· Unavailable' : '· Active'}
              </span>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              {activeSelectedCategory.isActive === false
                ? 'Entire category and its dishes are hidden from POS and guest QR menus.'
                : `${categoryItemCounts.get(activeSelectedCategory.id) || 0} dish${
                    (categoryItemCounts.get(activeSelectedCategory.id) || 0) === 1 ? '' : 'es'
                  } visible on POS and guest digital menus.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={togglingCatId === activeSelectedCategory.id}
              onClick={() => handleToggleCategoryActive(activeSelectedCategory)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                activeSelectedCategory.isActive === false
                  ? 'bg-emerald-700 hover:bg-emerald-800 border-emerald-700 text-white'
                  : 'bg-white dark:bg-[#181F26] border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800'
              }`}
            >
              {activeSelectedCategory.isActive === false ? (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  Enable Category
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  Make Unavailable
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => openManageCategoryModal(activeSelectedCategory)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
              Rename
            </button>
            <button
              type="button"
              onClick={() => setDeletingCat(activeSelectedCategory)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/20 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 text-xs font-semibold transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Search & Dietary Toolbar (only shown when items exist) */}
      {allItems.length > 0 && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes by name or description..."
              aria-label="Search dishes"
              className="w-full h-9 pl-9 pr-3 text-xs sm:text-[13px] rounded-lg border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/15 focus:border-amber-600/70 transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
            />
          </div>
          <CustomSelect
            ariaLabel="Filter by dietary type"
            testId="menu-diet-filter-select"
            value={dietFilter}
            onChange={(val) => setDietFilter(val as 'all' | DietaryType)}
            size="sm"
            className="sm:w-48 sm:ml-auto"
            triggerClassName="border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
            options={[
              { value: 'all', label: 'All Dietary Types' },
              { value: 'veg', label: 'Vegetarian' },
              { value: 'non_veg', label: 'Non-Vegetarian' },
              { value: 'vegan', label: 'Vegan' },
              { value: 'egg', label: 'Contains Egg' },
            ]}
          />
        </div>
      )}

      {isLoading ? (
        <SkeletonCardGrid count={6} variant="media" columnsClass="grid-cols-1 sm:grid-cols-2 xl:grid-cols-3" />
      ) : visibleItems.length === 0 ? (
        <DataPanel>
          <EmptyState
            title={
              allItems.length === 0
                ? 'Your menu is empty — add your first dish'
                : 'No matching dishes found'
            }
            description={
              allItems.length === 0
                ? 'Create your own custom categories directly inside the Add Menu Item form and upload real dish photos.'
                : 'Try switching categories or clearing your search filter, or add a new dish here.'
            }
            action={
              canManageMenu ? (
                <button
                  type="button"
                  onClick={openAddItemModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  Add Menu Item
                </button>
              ) : undefined
            }
          />
        </DataPanel>
      ) : (
        <>
          {/* Mobile Card Layout */}
          <div className="md:hidden space-y-3">
            {visibleItems.map((item) => {
              const catObj = categoryById.get(item.categoryId);
              const catLabel = catObj?.name;
              const isCatDisabled = catObj?.isActive === false;
              const cardPricing = resolveDishCardPricing(
                item.priceInr,
                item.variantsJson,
                item.offerPriceInr
              );
              return (
                <article
                  key={item.id}
                  data-testid={`catalog-mobile-card-${item.id}`}
                  className={`bg-white dark:bg-[#181F26] border rounded-xl p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-3.5 ${
                    isCatDisabled
                      ? 'border-amber-200/90 dark:border-amber-900/50 opacity-85'
                      : 'border-stone-200/90 dark:border-stone-800'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <DishImage
                      src={item.imageUrl}
                      alt={item.name}
                      fit="cover"
                      className="w-20 h-20 rounded-xl border border-stone-200/80 dark:border-stone-800 shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-semibold text-[15px] text-stone-900 dark:text-stone-100 leading-snug">
                          {item.name}
                        </h3>
                        <div className="text-right shrink-0">
                          {cardPricing.hasOffer && cardPricing.originalDisplay && (
                            <div className="font-mono-num text-[11px] text-stone-400 line-through leading-tight">
                              {cardPricing.originalDisplay}
                            </div>
                          )}
                          <span
                            className={`font-mono-num font-bold text-[15px] ${
                              cardPricing.hasOffer
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-stone-900 dark:text-stone-100'
                            }`}
                          >
                            {cardPricing.sellingDisplay}
                          </span>
                          {cardPricing.hasOffer && cardPricing.maxDiscountPercent > 0 && (
                            <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 leading-tight">
                              {cardPricing.maxDiscountPercent}% OFF
                            </div>
                          )}
                        </div>
                      </div>

                      {catLabel && (
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-[11px] font-medium text-amber-800 dark:text-amber-400">
                            {catLabel}
                          </span>
                          {isCatDisabled && (
                            <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              · Category unavailable
                            </span>
                          )}
                        </div>
                      )}

                      {item.description && (
                        <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-2 mt-1 leading-relaxed">
                          {item.description}
                        </p>
                      )}

                      {(item.variantsJson || []).length > 0 && (
                        <p className="text-[11px] font-mono-num font-medium text-amber-800 dark:text-amber-300 mt-1.5 leading-snug">
                          {formatVariantPriceSummary(item.priceInr, item.variantsJson, 3)}
                        </p>
                      )}

                      {(item.addonsJson || []).length > 0 && (
                        <p className="text-[11px] font-medium text-stone-600 dark:text-stone-400 mt-1 leading-snug">
                          Add-ons: {formatAddonSummary(item.addonsJson, 3)}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-stone-500">
                        <DietaryMark type={item.dietaryType} />
                        {item.requiresCooking === false ? (
                          <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400 font-medium">
                            <Snowflake className="w-3 h-3 shrink-0" />
                            No cooking
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 opacity-70" />
                            {item.prepTimeMins} min
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Card Action Bar: Availability + Edit + Delete */}
                  <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex items-center gap-2">
                    <CustomSelect
                      ariaLabel={`Availability for ${item.name}`}
                      value={item.availabilityStatus}
                      disabled={!canToggleAvailability}
                      onChange={(val) => handleAvailabilityChange(item, val)}
                      size="sm"
                      className="flex-1 min-w-0"
                      triggerClassName="font-medium bg-stone-50 dark:bg-stone-900"
                      options={[
                        { value: 'available', label: 'Available' },
                        { value: 'temporarily_unavailable', label: 'Temporarily Unavailable' },
                        { value: 'out_of_stock', label: 'Out of Stock' },
                        { value: 'available_soon', label: 'Available Soon' },
                        { value: 'hidden', label: 'Hidden' },
                      ]}
                    />
                    {canManageMenu && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditItemModal(item)}
                          aria-label={`Edit ${item.name}`}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold shrink-0 transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingItem(item)}
                          aria-label={`Delete ${item.name}`}
                          className="inline-flex items-center justify-center p-2 rounded-lg border border-red-200/80 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/20 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 shrink-0 transition-colors"
                          title={`Delete ${item.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop & Tablet Table Layout */}
          <DataPanel noPadding className="hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-100 dark:border-stone-800 bg-stone-50/40 dark:bg-stone-900/25 text-[10.5px] uppercase tracking-[0.05em] text-stone-400 dark:text-stone-500">
                    <th className="py-2.5 px-5 font-medium min-w-[280px]">Dish</th>
                    <th className="py-2.5 px-4 font-medium whitespace-nowrap">Category</th>
                    <th className="py-2.5 px-4 font-medium whitespace-nowrap">Dietary & Prep</th>
                    <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Price</th>
                    <th className="py-2.5 px-4 font-medium whitespace-nowrap">Availability</th>
                    {canManageMenu && (
                      <th className="py-2.5 px-5 font-medium text-right whitespace-nowrap">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-sm">
                  {visibleItems.map((item) => {
                    const cardPricing = resolveDishCardPricing(
                      item.priceInr,
                      item.variantsJson,
                      item.offerPriceInr
                    );
                    return (
                    <tr key={item.id} className="hover:bg-stone-50/60 dark:hover:bg-stone-900/35 transition-colors">
                      <td className="py-3 px-5 min-w-[280px]">
                        <div className="flex items-center gap-3.5">
                          <DishImage
                            src={item.imageUrl}
                            alt={item.name}
                            fit="cover"
                            className="w-14 h-14 rounded-xl border border-stone-200/80 dark:border-stone-800 shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-[13.5px] text-stone-900 dark:text-stone-100">
                                {item.name}
                              </span>
                              {item.isBestseller && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800/60 text-[9.5px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                                  Bestseller
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-stone-500 dark:text-stone-400 line-clamp-1 max-w-sm mt-0.5">
                              {item.description || 'No description added'}
                            </div>
                            {(item.addonsJson || []).length > 0 && (
                              <div className="text-[11px] text-stone-400 dark:text-stone-500 line-clamp-1 max-w-sm mt-0.5">
                                Add-ons: {formatAddonSummary(item.addonsJson, 3)}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-stone-100/90 dark:bg-stone-800/80 text-[11px] font-medium text-stone-600 dark:text-stone-300">
                          {categoryMap.get(item.categoryId) || '—'}
                        </span>
                        {categoryById.get(item.categoryId)?.isActive === false && (
                          <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                            Category unavailable
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <DietaryMark type={item.dietaryType} />
                        {item.requiresCooking === false ? (
                          <div className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400 font-medium mt-0.5">
                            <Snowflake className="w-3 h-3 shrink-0" />
                            No cooking
                          </div>
                        ) : (
                          <div className="text-stone-400 dark:text-stone-500 mt-0.5">{item.prepTimeMins} min prep</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-baseline justify-end gap-1.5">
                          {cardPricing.hasOffer && cardPricing.originalDisplay && (
                            <span className="font-mono-num text-xs text-stone-400 line-through">
                              {cardPricing.originalDisplay}
                            </span>
                          )}
                          <span
                            className={`font-mono-num text-[13.5px] font-semibold ${
                              cardPricing.hasOffer
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-stone-900 dark:text-stone-100'
                            }`}
                          >
                            {cardPricing.sellingDisplay}
                          </span>
                        </div>
                        {cardPricing.hasOffer && cardPricing.maxDiscountPercent > 0 && (
                          <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                            {cardPricing.maxDiscountPercent}% OFF
                          </div>
                        )}
                        {(item.variantsJson || []).length > 0 && (
                          <div className="text-[11px] font-mono-num text-stone-400 dark:text-stone-500 mt-0.5 max-w-[200px] ml-auto truncate">
                            {formatVariantPriceSummary(item.priceInr, item.variantsJson, 2)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <CustomSelect
                          ariaLabel={`Availability for ${item.name}`}
                          value={item.availabilityStatus}
                          disabled={!canToggleAvailability}
                          onChange={(val) => handleAvailabilityChange(item, val)}
                          size="sm"
                          className="w-48"
                          triggerClassName="font-medium"
                          options={[
                            { value: 'available', label: 'Available' },
                            { value: 'temporarily_unavailable', label: 'Temporarily Unavailable' },
                            { value: 'out_of_stock', label: 'Out of Stock' },
                            { value: 'available_soon', label: 'Available Soon' },
                            { value: 'hidden', label: 'Hidden' },
                          ]}
                        />
                      </td>
                      {canManageMenu && (
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditItemModal(item)}
                              aria-label={`Edit ${item.name}`}
                              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-stone-200/90 dark:border-stone-700 bg-stone-50/90 dark:bg-stone-800/70 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingItem(item)}
                              aria-label={`Delete ${item.name}`}
                              title={`Delete ${item.name}`}
                              className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-red-200/80 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/35 text-red-600 dark:text-red-400 hover:bg-red-100/80 dark:hover:bg-red-950/60 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </DataPanel>
        </>
      )}

      {/* Standalone Create Category Modal */}
      <ModalDialog open={addCatOpen} onClose={() => setAddCatOpen(false)} title="Create Menu Category">
        <form onSubmit={handleCreateCategory} className="space-y-4">
          <div>
            <label htmlFor="cat-name" className="block text-xs font-medium mb-1">
              Category Name
            </label>
            <input
              id="cat-name"
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="e.g. Coastal Seafood Specials"
              className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
            />
          </div>
          <button
            type="submit"
            disabled={savingCat || !catName.trim()}
            className="w-full py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-sm font-semibold"
          >
            {savingCat ? 'Creating...' : 'Create Category'}
          </button>
        </form>
      </ModalDialog>

      {/* Add / Edit Menu Item Modal */}
      <ModalDialog
        open={itemModalOpen}
        onClose={closeItemModal}
        title={editingItem ? 'Edit Menu Item' : 'Add New Menu Item'}
      >
        <form onSubmit={handleSaveDish} className="space-y-4">
          {dishFormError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {dishFormError}
            </div>
          )}

          {/* Dish Photo Upload */}
          <div>
            <label htmlFor="dish-photo-input" className="block text-xs font-medium mb-1.5">
              Dish Photo
            </label>
            <input
              id="dish-photo-input"
              ref={dishPhotoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleDishPhotoSelected}
              className="sr-only"
            />
            {itemImageUrl ? (
              <div className="rounded-xl border border-stone-200 dark:border-stone-700 overflow-hidden bg-stone-50 dark:bg-stone-900">
                <div className="w-full aspect-[16/10] max-h-56 bg-stone-100 dark:bg-stone-950/70 flex items-center justify-center p-2">
                  <img
                    src={itemImageUrl}
                    alt={itemName || 'Dish preview'}
                    className="max-w-full max-h-full w-auto h-auto object-contain rounded-lg"
                  />
                </div>
                <div className="px-3 py-2 flex items-center justify-between gap-2 border-t border-stone-200 dark:border-stone-800">
                  <span className="text-xs text-stone-500 dark:text-stone-400">
                    Photo ready
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={processingPhoto}
                      onClick={() => dishPhotoInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-medium hover:bg-stone-50 dark:hover:bg-stone-800"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Change
                    </button>
                    <button
                      type="button"
                      onClick={() => setItemImageUrl('')}
                      aria-label="Remove dish photo"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={processingPhoto}
                onClick={() => dishPhotoInputRef.current?.click()}
                className="w-full flex items-center gap-3.5 p-3.5 rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-900/60 hover:border-amber-600 hover:bg-amber-50/40 dark:hover:bg-amber-950/20 transition-colors text-left"
              >
                <div className="w-11 h-11 rounded-lg bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-700 flex items-center justify-center shrink-0 text-amber-700 dark:text-amber-400">
                  <Upload className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    {processingPhoto ? 'Optimizing photo...' : 'Upload Dish Photo'}
                  </div>
                  <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Choose from gallery or camera (JPG, PNG, WEBP)
                  </div>
                </div>
              </button>
            )}
          </div>

          {/* Dish Name */}
          <div>
            <label htmlFor="dish-name" className="block text-xs font-medium mb-1">
              Dish Name
            </label>
            <input
              id="dish-name"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g. Malabar Prawn Roast"
              className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
            />
          </div>

          {/* Category Selector + Inline "+ Add New Category" */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="dish-cat" className="block text-xs font-medium">
                Category
              </label>
              {categories.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setInlineCatOpen((prev) => !prev);
                    setDishFormError('');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add New Category
                </button>
              )}
            </div>

            {categories.length === 0 ? (
              <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900/60">
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  No categories yet in this account
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setInlineCatOpen(true);
                    setDishFormError('');
                  }}
                  aria-label="Add New Category"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add New Category
                </button>
              </div>
            ) : (
              <CustomSelect
                id="dish-cat"
                ariaLabel="Category"
                testId="dish-category-select"
                value={itemCatId === '' ? '' : String(itemCatId)}
                onChange={(val) => {
                  setItemCatId(val ? Number(val) : '');
                  setDishFormError('');
                }}
                placeholder="Select category..."
                options={categories.map((c) => ({
                  value: String(c.id),
                  label: c.name,
                }))}
              />
            )}

            {/* Inline Category Creator Panel */}
            {inlineCatOpen && (
              <div className="mt-2.5 p-3 rounded-xl border border-amber-700/30 bg-amber-50/50 dark:bg-amber-950/20 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    Create New Category
                  </span>
                  <button
                    type="button"
                    onClick={() => setInlineCatOpen(false)}
                    aria-label="Cancel new category"
                    className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 p-0.5"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  id="inline-cat-name"
                  type="text"
                  value={inlineCatName}
                  onChange={(e) => setInlineCatName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleInlineCreateCategory();
                    }
                  }}
                  placeholder="e.g. Biryani & Pulao"
                  aria-label="New Category Name"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setInlineCatOpen(false)}
                    className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingInlineCat || !inlineCatName.trim()}
                    onClick={handleInlineCreateCategory}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {savingInlineCat ? 'Saving...' : 'Save Category'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Price & Prep Time */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="dish-price"
                className={`block text-xs font-medium mb-1 ${
                  multiPriceEnabled ? 'text-stone-400 dark:text-stone-500' : ''
                }`}
              >
                Base Price (₹)
              </label>
              <input
                id="dish-price"
                type="number"
                required={!multiPriceEnabled}
                disabled={multiPriceEnabled}
                min={1}
                value={
                  multiPriceEnabled
                    ? (() => {
                        const autoBase = resolveBasePriceFromDrafts(variantDrafts);
                        return autoBase !== null ? String(autoBase) : '';
                      })()
                    : itemPrice
                }
                placeholder={multiPriceEnabled ? 'Auto from prices below' : '325'}
                onChange={(e) => setItemPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 disabled:bg-stone-100 dark:disabled:bg-stone-800/70 disabled:text-stone-400 dark:disabled:text-stone-500 disabled:cursor-not-allowed"
              />
            </div>
            <div>
              <label
                htmlFor="dish-prep"
                className={`block text-xs font-medium mb-1 ${
                  noCookingRequired ? 'text-stone-400 dark:text-stone-500' : ''
                }`}
              >
                Prep Time (mins)
              </label>
              <input
                id="dish-prep"
                type="number"
                min={0}
                disabled={noCookingRequired}
                value={noCookingRequired ? '0' : itemPrepMins}
                placeholder={noCookingRequired ? '0' : '15'}
                onChange={(e) => setItemPrepMins(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 disabled:bg-stone-100 dark:disabled:bg-stone-800/70 disabled:text-stone-400 dark:disabled:text-stone-500 disabled:cursor-not-allowed"
              />
            </div>
          </div>

          {/* Non-cooked / Direct-serve item checkmark option */}
          <label
            htmlFor="dish-no-cooking"
            data-testid="dish-no-cooking-label"
            className={`flex items-start gap-3 px-3.5 py-3 rounded-xl border cursor-pointer transition-colors ${
              noCookingRequired
                ? 'border-sky-300 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30'
                : 'border-stone-200 dark:border-stone-700/90 bg-white dark:bg-stone-900/50 hover:bg-stone-50/80 dark:hover:bg-stone-800/40'
            }`}
          >
            <input
              id="dish-no-cooking"
              data-testid="dish-no-cooking-checkbox"
              type="checkbox"
              checked={noCookingRequired}
              onChange={(e) => {
                const checked = e.target.checked;
                setNoCookingRequired(checked);
                if (checked) {
                  setItemPrepMins('0');
                } else if (!itemPrepMins || Number(itemPrepMins) <= 0) {
                  setItemPrepMins('15');
                }
                if (dishFormError) setDishFormError('');
              }}
              className="mt-0.5 w-4 h-4 rounded border-stone-300 dark:border-stone-600 accent-sky-700 shrink-0 cursor-pointer"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-stone-900 dark:text-stone-100 leading-tight">
                <Snowflake
                  className={`w-3.5 h-3.5 shrink-0 ${
                    noCookingRequired
                      ? 'text-sky-700 dark:text-sky-400'
                      : 'text-stone-400 dark:text-stone-500'
                  }`}
                />
                <span>No cooking needed (Direct serve)</span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 leading-snug">
                For cold water, soft drinks, ice cream, or packaged items.
              </p>
            </div>
          </label>

          {/* Unified Pricing & Customization Options */}
          <div>
            <div className="text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
              Pricing &amp; Options
            </div>
            <div
              data-testid="dish-options-group"
              className="rounded-xl border border-stone-200 dark:border-stone-700/90 bg-white dark:bg-stone-900/50 overflow-hidden divide-y divide-stone-100 dark:divide-stone-800"
            >
              <SpecialOfferEditor
                enabled={specialOfferEnabled}
                multiPriceEnabled={multiPriceEnabled}
                basePriceInr={Number(itemPrice)}
                offerPrice={itemOfferPrice}
                onToggle={handleToggleSpecialOffer}
                onChangeOfferPrice={(val) => {
                  setItemOfferPrice(val);
                  if (dishFormError) setDishFormError('');
                }}
              />

              <MultiPriceVariantEditor
                enabled={multiPriceEnabled}
                specialOfferEnabled={specialOfferEnabled}
                drafts={variantDrafts}
                onToggle={handleToggleMultiPrice}
                onChangeDrafts={(next) => {
                  setVariantDrafts(next);
                  if (dishFormError) setDishFormError('');
                }}
              />

              <AddonsEditor
                enabled={addonsEnabled}
                drafts={addonDrafts}
                onToggle={handleToggleAddons}
                onChangeDrafts={(next) => {
                  setAddonDrafts(next);
                  if (dishFormError) setDishFormError('');
                }}
              />
            </div>
          </div>

          {/* Dietary Label */}
          <div>
            <label htmlFor="dish-diet" className="block text-xs font-medium mb-1">
              Dietary Label
            </label>
            <CustomSelect
              id="dish-diet"
              ariaLabel="Dietary Label"
              testId="dish-diet-select"
              value={itemDiet}
              onChange={(val) => setItemDiet(val as DietaryType)}
              options={[
                { value: 'veg', label: 'Vegetarian' },
                { value: 'non_veg', label: 'Non-Vegetarian' },
                { value: 'vegan', label: 'Vegan' },
                { value: 'egg', label: 'Contains Egg' },
              ]}
            />
          </div>

          {/* Description */}
          <div>
            <label htmlFor="dish-desc" className="block text-xs font-medium mb-1">
              Description
            </label>
            <textarea
              id="dish-desc"
              rows={2}
              value={itemDesc}
              onChange={(e) => setItemDesc(e.target.value)}
              placeholder="Key flavors, preparation method, accompaniments..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
            />
          </div>

          <button
            type="submit"
            disabled={submittingDish || processingPhoto}
            className="w-full py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-sm font-semibold"
          >
            {submittingDish
              ? editingItem
                ? 'Saving Changes...'
                : 'Publishing...'
              : editingItem
              ? 'Save Changes'
              : 'Publish to Menu'}
          </button>
        </form>
      </ModalDialog>

      {/* Delete Menu Item Confirmation Modal */}
      <ModalDialog
        open={Boolean(deletingItem)}
        onClose={() => !deletingInFlight && setDeletingItem(null)}
        title="Delete Menu Item"
        maxWidth="max-w-sm"
      >
        {deletingItem && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 flex items-center justify-center shrink-0 text-red-700 dark:text-red-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                Are you sure you want to delete{' '}
                <span className="font-semibold text-stone-900 dark:text-stone-100">
                  {deletingItem.name}
                </span>
                ? This removes it immediately from your POS and guest digital menu.
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingInFlight}
                onClick={() => setDeletingItem(null)}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingInFlight}
                onClick={handleConfirmDeleteDish}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white text-xs font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingInFlight ? 'Deleting...' : 'Delete Dish'}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Manage Category Modal (Rename, Enable/Disable, Delete) */}
      <ModalDialog
        open={Boolean(managingCat)}
        onClose={() => !savingCatChanges && setManagingCat(null)}
        title="Manage Category"
        subtitle={managingCat ? `${categoryItemCounts.get(managingCat.id) || 0} dishes in this category` : undefined}
        maxWidth="max-w-md"
      >
        {managingCat && (
          <div className="space-y-5">
            {/* Rename Section */}
            <form onSubmit={handleRenameCategory} className="space-y-2.5">
              <label htmlFor="rename-cat-input" className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Category Name
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="rename-cat-input"
                  required
                  value={renameCatValue}
                  onChange={(e) => setRenameCatValue(e.target.value)}
                  placeholder="Enter category name"
                  className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
                <button
                  type="submit"
                  disabled={
                    savingCatChanges ||
                    !renameCatValue.trim() ||
                    renameCatValue.trim() === managingCat.name
                  }
                  className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-semibold shrink-0"
                >
                  {savingCatChanges ? 'Saving...' : 'Save Name'}
                </button>
              </div>
            </form>

            {/* Enable / Disable Entire Category */}
            <div className="p-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  {managingCat.isActive === false ? 'Category Unavailable' : 'Category Active'}
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
                  {managingCat.isActive === false
                    ? 'Hidden from POS billing and guest QR menus. Turn on to restore.'
                    : 'Turn off to temporarily hide this entire category and all dishes under it.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={managingCat.isActive !== false}
                aria-label={`Toggle availability for ${managingCat.name}`}
                disabled={togglingCatId === managingCat.id}
                onClick={() => handleToggleCategoryActive(managingCat)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  managingCat.isActive !== false
                    ? 'bg-emerald-600'
                    : 'bg-stone-300 dark:bg-stone-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    managingCat.isActive !== false ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Danger Zone: Delete Category + All Dishes */}
            <div className="p-3.5 rounded-xl border border-red-200/80 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 space-y-2.5">
              <div>
                <div className="text-xs font-semibold text-red-800 dark:text-red-300">
                  Delete Category
                </div>
                <p className="text-xs text-red-700/80 dark:text-red-400/90 mt-0.5 leading-relaxed">
                  Deleting this category will permanently delete all{' '}
                  <span className="font-semibold">
                    {categoryItemCounts.get(managingCat.id) || 0} dish
                    {(categoryItemCounts.get(managingCat.id) || 0) === 1 ? '' : 'es'}
                  </span>{' '}
                  under it.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeletingCat(managingCat)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Category & All Dishes
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Delete Category Confirmation Modal */}
      <ModalDialog
        open={Boolean(deletingCat)}
        onClose={() => !deletingCatInFlight && setDeletingCat(null)}
        title="Delete Category"
        maxWidth="max-w-sm"
      >
        {deletingCat && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 flex items-center justify-center shrink-0 text-red-700 dark:text-red-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                Are you sure you want to delete{' '}
                <span className="font-semibold text-stone-900 dark:text-stone-100">
                  {deletingCat.name}
                </span>
                ?{' '}
                {(categoryItemCounts.get(deletingCat.id) || 0) > 0 ? (
                  <>
                    All{' '}
                    <span className="font-semibold text-red-700 dark:text-red-400">
                      {categoryItemCounts.get(deletingCat.id)} dish
                      {categoryItemCounts.get(deletingCat.id) === 1 ? '' : 'es'}
                    </span>{' '}
                    inside this category will also be permanently deleted.
                  </>
                ) : (
                  'This category will be permanently removed from your menu.'
                )}
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingCatInFlight}
                onClick={() => setDeletingCat(null)}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingCatInFlight}
                onClick={handleConfirmDeleteCategory}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white text-xs font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingCatInFlight
                  ? 'Deleting...'
                  : (categoryItemCounts.get(deletingCat.id) || 0) > 0
                  ? 'Delete Category & Dishes'
                  : 'Delete Category'}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
