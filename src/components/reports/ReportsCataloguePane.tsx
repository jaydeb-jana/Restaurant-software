import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  Layers,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import type {
  CustomReportRecord,
  ReportCategoryMeta,
  ReportDefinition,
} from '../../lib/report-types';

interface ReportsCataloguePaneProps {
  categories: ReportCategoryMeta[];
  reports: ReportDefinition[];
  customReports: CustomReportRecord[];
  activeReportId: string | null;
  activeCustomReportId: number | null;
  onSelectReport: (reportId: string) => void;
  onSelectCustomReport: (customReport: CustomReportRecord) => void;
  onToggleFavorite: (customReport: CustomReportRecord) => void;
  onDeleteCustomReport: (customReport: CustomReportRecord) => void;
  onOpenBuilder: () => void;
  onOpenNewAiChat: () => void;
}

export const ReportsCataloguePane: React.FC<ReportsCataloguePaneProps> = ({
  categories,
  reports,
  customReports,
  activeReportId,
  activeCustomReportId,
  onSelectReport,
  onSelectCustomReport,
  onToggleFavorite,
  onDeleteCustomReport,
  onOpenBuilder,
  onOpenNewAiChat,
}) => {
  const [query, setQuery] = useState('');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    custom: true,
    main_financial: true,
    gst: true,
    sales: true,
    purchase: false,
  });

  const q = query.trim().toLowerCase();

  const filteredReportsByCat = useMemo(() => {
    const map = new Map<string, ReportDefinition[]>();
    for (const cat of categories) {
      map.set(cat.id, []);
    }
    for (const r of reports) {
      if (q) {
        const match =
          r.title.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q) ||
          r.keywords.some((k) => k.toLowerCase().includes(q));
        if (!match) continue;
      }
      const list = map.get(r.category) || [];
      list.push(r);
      map.set(r.category, list);
    }
    return map;
  }, [categories, reports, q]);

  const filteredCustom = useMemo(() => {
    if (!q) return customReports;
    return customReports.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
    );
  }, [customReports, q]);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const totalMatches = useMemo(() => {
    let count = 0;
    filteredReportsByCat.forEach((arr) => {
      count += arr.length;
    });
    return count;
  }, [filteredReportsByCat]);

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="p-3 border-b border-stone-200 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-stone-900 dark:text-white">
            <FolderOpen className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <span>Reports ({totalMatches})</span>
          </div>
          <button
            type="button"
            onClick={onOpenBuilder}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-stone-200 dark:border-slate-700 text-[11px] font-medium text-stone-700 dark:text-slate-200 hover:border-amber-600 whitespace-nowrap shrink-0"
            title="New custom report"
          >
            <Plus className="w-3 h-3" />
            Custom
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search 60+ reports..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-stone-900 dark:text-white placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-amber-600"
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onOpenNewAiChat}
            className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            AI Reports
          </button>
          <Link
            to="/analytics/gst-filing"
            className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-stone-700 dark:text-slate-200 hover:border-amber-500/60 whitespace-nowrap"
          >
            GST Filing
            <ExternalLink className="w-3 h-3 opacity-60" />
          </Link>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-1">
        {/* Saved Custom Reports */}
        <div>
          <button
            type="button"
            onClick={() => toggleGroup('custom')}
            className="w-full flex items-center justify-between px-2 py-1.5 rounded-md text-xs font-semibold text-stone-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800"
          >
            <span className="flex items-center gap-1.5 truncate">
              {openGroups.custom || q ? (
                <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-60" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
              )}
              <Layers className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
              <span className="truncate">Custom Reports</span>
            </span>
            <span className="text-[11px] font-mono-num text-stone-400">{filteredCustom.length}</span>
          </button>
          {(openGroups.custom || q) && (
            <div className="ml-3 pl-2 border-l border-stone-200 dark:border-slate-700/80 space-y-0.5 mt-0.5 mb-2">
              {filteredCustom.length === 0 ? (
                <div className="px-2 py-1.5 text-[11px] text-stone-400 dark:text-slate-500">
                  No custom reports yet. Combine reports via AI or click + Custom.
                </div>
              ) : (
                filteredCustom.map((c) => {
                  const active = activeCustomReportId === c.id;
                  return (
                    <div
                      key={c.id}
                      className={`group flex items-center justify-between gap-1 rounded-md px-2 py-1.5 text-xs transition-colors ${
                        active
                          ? 'bg-amber-100/80 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 font-medium'
                          : 'text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectCustomReport(c)}
                        className="flex-1 text-left truncate"
                      >
                        {c.title}
                      </button>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite(c);
                          }}
                          className={`p-0.5 rounded hover:bg-stone-200/70 dark:hover:bg-slate-700 ${
                            c.isFavorite ? 'text-amber-600' : 'text-stone-400 opacity-0 group-hover:opacity-100'
                          }`}
                          aria-label={c.isFavorite ? 'Unpin favorite' : 'Pin favorite'}
                        >
                          <Star className={`w-3 h-3 ${c.isFavorite ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCustomReport(c);
                          }}
                          className="p-0.5 rounded text-stone-400 hover:text-rose-600 opacity-0 group-hover:opacity-100"
                          aria-label="Delete custom report"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* 12 Ready-Made Categories */}
        {categories.map((cat) => {
          const items = filteredReportsByCat.get(cat.id) || [];
          if (q && items.length === 0) return null;
          const isOpen = Boolean(openGroups[cat.id] || q);
          return (
            <div key={cat.id}>
              <button
                type="button"
                onClick={() => toggleGroup(cat.id)}
                className="w-full flex items-center justify-between px-2 py-1.5 rounded-md text-xs font-semibold text-stone-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800"
              >
                <span className="flex items-center gap-1.5 truncate">
                  {isOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-60" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
                  )}
                  <FileSpreadsheet className="w-3.5 h-3.5 text-stone-400 dark:text-slate-500 shrink-0" />
                  <span className="truncate">{cat.label}</span>
                </span>
                <span className="text-[11px] font-mono-num text-stone-400">{items.length}</span>
              </button>
              {isOpen && (
                <div className="ml-3 pl-2 border-l border-stone-200 dark:border-slate-700/80 space-y-0.5 mt-0.5 mb-2">
                  {items.map((rep) => {
                    const active = activeReportId === rep.id && !activeCustomReportId;
                    return (
                      <button
                        key={rep.id}
                        type="button"
                        onClick={() => onSelectReport(rep.id)}
                        className={`w-full flex items-center justify-between gap-2 text-left rounded-md px-2 py-1.5 text-xs transition-colors ${
                          active
                            ? 'bg-amber-100/80 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 font-medium'
                            : 'text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="truncate">{rep.shortTitle || rep.title}</span>
                        {rep.supportsGstr1Json && (
                          <span className="text-[10px] font-mono-num text-amber-700 dark:text-amber-400 shrink-0">
                            JSON
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
