import { Plus, PlusCircle, Trash2 } from 'lucide-react';
import {
  createAddonDraft,
  isAddonFree,
  MAX_MENU_ADDONS,
  type AddonDraft,
} from '../../lib/menu-variants';

interface AddonsEditorProps {
  enabled: boolean;
  drafts: AddonDraft[];
  onToggle: (checked: boolean) => void;
  onChangeDrafts: (next: AddonDraft[]) => void;
}

export function AddonsEditor({
  enabled,
  drafts,
  onToggle,
  onChangeDrafts,
}: AddonsEditorProps) {
  function handleUpdateRow(id: string, field: 'name' | 'price', value: string) {
    onChangeDrafts(
      drafts.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  }

  function handleAddRow() {
    if (drafts.length >= MAX_MENU_ADDONS) return;
    onChangeDrafts([...drafts, createAddonDraft('', '')]);
  }

  function handleRemoveRow(id: string) {
    if (drafts.length <= 1) {
      onChangeDrafts([createAddonDraft('', '')]);
      return;
    }
    onChangeDrafts(drafts.filter((row) => row.id !== id));
  }

  const configuredCount = drafts.filter((d) => d.name.trim() !== '').length;

  return (
    <div className="transition-colors">
      <button
        id="dish-addons-toggle"
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={() => onToggle(!enabled)}
        className="w-full min-h-[56px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-stone-50/80 dark:hover:bg-stone-800/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
              enabled
                ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400'
            }`}
          >
            <PlusCircle className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-semibold text-stone-900 dark:text-stone-100 truncate">
                Add-ons &amp; Extras
              </span>
              {enabled && configuredCount > 0 && (
                <span className="text-[11px] font-medium font-mono-num text-amber-800 dark:text-amber-300 whitespace-nowrap shrink-0">
                  · {configuredCount} {configuredCount === 1 ? 'add-on' : 'add-ons'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
              Paid extras or free toppings (₹0)
            </p>
          </div>
        </div>

        {/* Sleek Switch Control */}
        <span
          aria-hidden="true"
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
            enabled ? 'bg-amber-700' : 'bg-stone-200 dark:bg-stone-700'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
              enabled ? 'translate-x-[18px]' : 'translate-x-[2px]'
            }`}
          />
        </span>
      </button>

      {/* Expandable Add-ons List */}
      {enabled && (
        <div
          data-testid="addons-editor-panel"
          className="px-3.5 py-3 border-t border-stone-100 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/35 space-y-2.5"
        >
          {/* Column Labels */}
          <div className="grid grid-cols-[minmax(0,1fr)_116px_36px] sm:grid-cols-[minmax(0,1fr)_136px_36px] gap-2 px-0.5">
            <span className="text-[11px] font-medium text-stone-600 dark:text-stone-400">
              Add-on Name
            </span>
            <span className="text-[11px] font-medium text-stone-600 dark:text-stone-400">
              Price (₹0 = Free)
            </span>
            <span className="sr-only">Action</span>
          </div>

          {/* Rows */}
          <div className="space-y-2">
            {drafts.map((row, idx) => {
              const rowFree = isAddonFree(row.price);
              return (
                <div
                  key={row.id}
                  className="grid grid-cols-[minmax(0,1fr)_116px_36px] sm:grid-cols-[minmax(0,1fr)_136px_36px] gap-2 items-center"
                >
                  <input
                    type="text"
                    value={row.name}
                    onChange={(e) => handleUpdateRow(row.id, 'name', e.target.value)}
                    placeholder={
                      idx === 0
                        ? 'e.g. Extra Mozzarella'
                        : idx === 1
                        ? 'e.g. Extra Spicy'
                        : 'e.g. Garlic Dip'
                    }
                    aria-label={`Add-on name ${idx + 1}`}
                    maxLength={80}
                    className="w-full min-w-0 px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 placeholder:text-stone-400"
                  />

                  <div className="relative">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono-num text-stone-400"
                    >
                      ₹
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={row.price}
                      onChange={(e) => handleUpdateRow(row.id, 'price', e.target.value)}
                      placeholder="0"
                      aria-label={`Price in rupees for add-on ${idx + 1}`}
                      className={`w-full pl-6 py-2 text-sm font-mono-num rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 ${
                        rowFree ? 'pr-11' : 'pr-2.5'
                      }`}
                    />
                    {rowFree && (
                      <span
                        data-testid={`addon-free-tag-${idx}`}
                        className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400"
                      >
                        Free
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveRow(row.id)}
                    aria-label={`Remove add-on ${idx + 1}`}
                    title="Remove add-on"
                    className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-500 hover:text-red-700 hover:border-red-300 dark:hover:text-red-400 dark:hover:border-red-900/70 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Add Another Add-on Button */}
          {drafts.length < MAX_MENU_ADDONS && (
            <button
              type="button"
              onClick={handleAddRow}
              className="w-full min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:border-amber-700/50 hover:bg-amber-50/60 dark:hover:bg-amber-950/30 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Another Add-on
            </button>
          )}
        </div>
      )}
    </div>
  );
}
