import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Loader2,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Save,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import {
  formatCompactDateTime,
  type AdminNoteColor,
  type AdminNoteRow,
} from './adminTypes';

const COLOR_OPTIONS: Array<{
  id: AdminNoteColor;
  label: string;
  swatch: string;
  cardClass: string;
  borderClass: string;
}> = [
  {
    id: 'default',
    label: 'Default',
    swatch: 'bg-slate-200 dark:bg-slate-600 border-slate-300 dark:border-slate-500',
    cardClass: 'bg-white dark:bg-[#111827]',
    borderClass: 'border-slate-200/80 dark:border-slate-800',
  },
  {
    id: 'amber',
    label: 'Amber',
    swatch: 'bg-amber-300 border-amber-400',
    cardClass: 'bg-amber-50/75 dark:bg-amber-950/25',
    borderClass: 'border-amber-200/80 dark:border-amber-900/50',
  },
  {
    id: 'emerald',
    label: 'Green',
    swatch: 'bg-emerald-300 border-emerald-400',
    cardClass: 'bg-emerald-50/70 dark:bg-emerald-950/25',
    borderClass: 'border-emerald-200/80 dark:border-emerald-900/50',
  },
  {
    id: 'sky',
    label: 'Blue',
    swatch: 'bg-sky-300 border-sky-400',
    cardClass: 'bg-sky-50/75 dark:bg-sky-950/25',
    borderClass: 'border-sky-200/80 dark:border-sky-900/50',
  },
  {
    id: 'rose',
    label: 'Rose',
    swatch: 'bg-rose-300 border-rose-400',
    cardClass: 'bg-rose-50/70 dark:bg-rose-950/25',
    borderClass: 'border-rose-200/80 dark:border-rose-900/50',
  },
];

function getColorMeta(color: AdminNoteColor) {
  return COLOR_OPTIONS.find((c) => c.id === color) || COLOR_OPTIONS[0];
}

export function AdminNotesTab() {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const { data, isLoading, error } = useQuery<{ notes: AdminNoteRow[] }>({
    queryKey: ['super-admin-notes'],
    queryFn: () => apiFetch('/api/super-admin/notes'),
  });

  // Composer state
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newColor, setNewColor] = useState<AdminNoteColor>('default');
  const [newPinned, setNewPinned] = useState(false);
  const [composerError, setComposerError] = useState('');

  // Search & filter
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'pinned'>('all');

  // Inline edit state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editColor, setEditColor] = useState<AdminNoteColor>('default');
  const [editPinned, setEditPinned] = useState(false);
  const [editError, setEditError] = useState('');

  // Two-step inline delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const createMutation = useMutation({
    mutationFn: (payload: {
      title: string;
      content: string;
      color: AdminNoteColor;
      isPinned: boolean;
    }) =>
      apiFetch<{ note: AdminNoteRow }>('/api/super-admin/notes', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setNewTitle('');
      setNewContent('');
      setNewColor('default');
      setNewPinned(false);
      setComposerError('');
      queryClient.invalidateQueries({ queryKey: ['super-admin-notes'] });
      addToast({ type: 'success', title: 'Note saved' });
    },
    onError: (err: Error) => {
      setComposerError(err.message || 'Failed to save note.');
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: {
      id: number;
      title?: string;
      content?: string;
      color?: AdminNoteColor;
      isPinned?: boolean;
    }) =>
      apiFetch<{ note: AdminNoteRow }>(`/api/super-admin/notes/${payload.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: payload.title,
          content: payload.content,
          color: payload.color,
          isPinned: payload.isPinned,
        }),
      }),
    onSuccess: (_res, vars) => {
      setEditError('');
      if (editingId === vars.id && vars.title !== undefined) {
        setEditingId(null);
      }
      queryClient.invalidateQueries({ queryKey: ['super-admin-notes'] });
      if (vars.title !== undefined || vars.content !== undefined) {
        addToast({ type: 'success', title: 'Note updated' });
      }
    },
    onError: (err: Error) => {
      setEditError(err.message || 'Failed to update note.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      apiFetch<{ ok: boolean }>(`/api/super-admin/notes/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: (_res, id) => {
      setConfirmDeleteId(null);
      if (editingId === id) setEditingId(null);
      queryClient.invalidateQueries({ queryKey: ['super-admin-notes'] });
      addToast({ type: 'info', title: 'Note deleted' });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: err.message || 'Failed to delete note' });
    },
  });

  const allNotes = data?.notes ?? [];

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allNotes.filter((n) => {
      if (filterMode === 'pinned' && !n.isPinned) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)
      );
    });
  }, [allNotes, search, filterMode]);

  const pinnedNotes = useMemo(
    () => filteredNotes.filter((n) => n.isPinned),
    [filteredNotes]
  );
  const regularNotes = useMemo(
    () => filteredNotes.filter((n) => !n.isPinned),
    [filteredNotes]
  );
  const totalPinnedCount = useMemo(
    () => allNotes.filter((n) => n.isPinned).length,
    [allNotes]
  );

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setComposerError('');
    if (!newTitle.trim() && !newContent.trim()) {
      setComposerError('Please enter a title or note text before saving.');
      return;
    }
    createMutation.mutate({
      title: newTitle.trim(),
      content: newContent.trim(),
      color: newColor,
      isPinned: newPinned,
    });
  }

  function startEditing(note: AdminNoteRow) {
    setConfirmDeleteId(null);
    setEditError('');
    setEditingId(note.id);
    setEditTitle(note.title);
    setEditContent(note.content);
    setEditColor(note.color);
    setEditPinned(note.isPinned);
  }

  function handleSaveEdit(e: React.FormEvent, id: number) {
    e.preventDefault();
    setEditError('');
    if (!editTitle.trim() && !editContent.trim()) {
      setEditError('Note cannot be empty.');
      return;
    }
    updateMutation.mutate({
      id,
      title: editTitle.trim(),
      content: editContent.trim(),
      color: editColor,
      isPinned: editPinned,
    });
  }

  const newColorMeta = getColorMeta(newColor);

  const renderNoteCard = (note: AdminNoteRow) => {
    const isEditing = editingId === note.id;
    const isConfirmingDelete = confirmDeleteId === note.id;
    const meta = getColorMeta(isEditing ? editColor : note.color);

    if (isEditing) {
      return (
        <form
          key={note.id}
          onSubmit={(e) => handleSaveEdit(e, note.id)}
          className={`rounded-2xl border p-4 sm:p-5 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)] ${meta.cardClass} ${meta.borderClass}`}
        >
          <input
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            maxLength={160}
            placeholder="Title (optional)"
            className="w-full bg-transparent text-sm font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none border-b border-slate-200/80 dark:border-slate-700/80 pb-2"
          />
          <textarea
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            maxLength={10000}
            rows={5}
            placeholder="Write your note..."
            className="w-full bg-transparent text-sm leading-relaxed text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none resize-y"
          />

          {editError && (
            <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
              {editError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
            <div className="flex items-center gap-1.5">
              {COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setEditColor(opt.id)}
                  title={opt.label}
                  aria-label={`Set color ${opt.label}`}
                  className={`w-5 h-5 rounded-full border flex items-center justify-center transition-transform ${opt.swatch} ${
                    editColor === opt.id ? 'scale-110 ring-2 ring-slate-900/25 dark:ring-slate-100/30' : ''
                  }`}
                >
                  {editColor === opt.id && (
                    <Check className="w-3 h-3 text-slate-900" />
                  )}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setEditPinned((v) => !v)}
                aria-label={editPinned ? 'Unpin note' : 'Pin note'}
                className={`ml-1 h-7 px-2 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                  editPinned
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10'
                }`}
              >
                {editPinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                <span>{editPinned ? 'Pinned' : 'Pin'}</span>
              </button>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setEditError('');
                }}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updateMutation.isPending}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {updateMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Save</span>
              </button>
            </div>
          </div>
        </form>
      );
    }

    return (
      <article
        key={note.id}
        className={`flex flex-col rounded-2xl border p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] transition-colors ${meta.cardClass} ${meta.borderClass}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            {note.title ? (
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 break-words leading-snug">
                {note.title}
              </h4>
            ) : (
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-slate-400">
                Untitled Note
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() =>
              updateMutation.mutate({ id: note.id, isPinned: !note.isPinned })
            }
            disabled={updateMutation.isPending}
            aria-label={note.isPinned ? 'Unpin note' : 'Pin note'}
            title={note.isPinned ? 'Unpin note' : 'Pin note'}
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
              note.isPinned
                ? 'bg-slate-900/90 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10'
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
          </button>
        </div>

        {note.content && (
          <p className="mt-2.5 text-[13px] leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words flex-1">
            {note.content}
          </p>
        )}

        <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-700/60 flex items-center justify-between gap-2">
          <span className="font-mono-num text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
            {formatCompactDateTime(note.updatedAt)}
          </span>

          {isConfirmingDelete ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="h-7 px-2 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(note.id)}
                className="h-7 px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
              >
                {deleteMutation.isPending ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Trash2 className="w-3 h-3" />
                )}
                <span>Delete</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => startEditing(note)}
                aria-label="Edit note"
                className="h-8 px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 inline-flex items-center gap-1 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(note.id)}
                aria-label="Delete note"
                className="w-8 h-8 rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-5" data-testid="admin-notes-tab">
      {/* Quick Note Composer */}
      <form
        onSubmit={handleCreate}
        className={`rounded-2xl border p-5 sm:p-6 space-y-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] transition-colors ${newColorMeta.cardClass} ${newColorMeta.borderClass}`}
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-slate-700/70">
          <div className="flex items-center gap-2">
            <StickyNote className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              New Note
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setNewPinned((v) => !v)}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-[11.5px] font-medium transition-colors ${
              newPinned
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300 border border-slate-200/90 dark:border-slate-700 hover:bg-slate-900/5 dark:hover:bg-white/10'
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
            <span>{newPinned ? 'Pinned' : 'Pin'}</span>
          </button>
        </div>

        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          maxLength={160}
          placeholder="Title (optional)"
          className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/80 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/15 dark:focus:ring-slate-100/20"
        />

        <textarea
          value={newContent}
          onChange={(e) => setNewContent(e.target.value)}
          maxLength={10000}
          rows={4}
          placeholder="Write your note here..."
          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/80 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/15 dark:focus:ring-slate-100/20 resize-y"
        />

        {composerError && (
          <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
            {composerError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Color
            </span>
            <div className="flex items-center gap-1.5">
              {COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setNewColor(opt.id)}
                  title={opt.label}
                  aria-label={`Choose ${opt.label} color`}
                  className={`w-6 h-6 rounded-full border flex items-center justify-center transition-transform ${opt.swatch} ${
                    newColor === opt.id ? 'scale-110 ring-2 ring-slate-900/25 dark:ring-slate-100/30' : ''
                  }`}
                >
                  {newColor === opt.id && (
                    <Check className="w-3 h-3 text-slate-900" />
                  )}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={createMutation.isPending || (!newTitle.trim() && !newContent.trim())}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity ml-auto"
          >
            {createMutation.isPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            <span>{createMutation.isPending ? 'Saving...' : 'Save Note'}</span>
          </button>
        </div>
      </form>

      {/* Search & Filter Controls */}
      {allNotes.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes..."
              className="w-full h-10 pl-9 pr-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/15 dark:focus:ring-slate-100/20"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="inline-flex items-center p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] self-start">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors font-mono-num ${
                filterMode === 'all'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              All ({allNotes.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('pinned')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors font-mono-num ${
                filterMode === 'pinned'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Pinned ({totalPinnedCount})
            </button>
          </div>
        </div>
      )}

      {/* Loading State */}
      {isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3"
            >
              <div className="rc-skeleton h-4 w-1/2 rounded-md" />
              <div className="rc-skeleton-soft h-3 w-full rounded-md" />
              <div className="rc-skeleton-soft h-3 w-4/5 rounded-md" />
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-between">
                <div className="rc-skeleton-soft h-3 w-20 rounded-md" />
                <div className="rc-skeleton-soft h-3 w-12 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Error State */}
      {!isLoading && error && (
        <div className="bg-white dark:bg-[#111827] border border-red-200 dark:border-red-900/60 rounded-2xl p-5 text-sm text-red-700 dark:text-red-400">
          {error instanceof Error ? error.message : 'Unable to load notes.'}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && allNotes.length === 0 && (
        <div className="bg-white dark:bg-[#111827] border border-dashed border-slate-300/90 dark:border-slate-700 rounded-2xl p-10 text-center">
          <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto mb-3">
            <StickyNote className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            No saved notes yet
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mx-auto">
            Write a reminder, checklist, or important detail above and tap Save Note to keep it here safely.
          </p>
        </div>
      )}

      {/* No Search Matches */}
      {!isLoading && !error && allNotes.length > 0 && filteredNotes.length === 0 && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No notes match your current filter.
          </p>
        </div>
      )}

      {/* Pinned Notes Section */}
      {!isLoading && !error && pinnedNotes.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400 px-1">
            <Pin className="w-3 h-3" />
            <span>Pinned</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch">
            {pinnedNotes.map(renderNoteCard)}
          </div>
        </section>
      )}

      {/* Other Notes Section */}
      {!isLoading && !error && regularNotes.length > 0 && (
        <section className="space-y-2.5">
          {pinnedNotes.length > 0 && (
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400 px-1">
              Other Notes
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch">
            {regularNotes.map(renderNoteCard)}
          </div>
        </section>
      )}
    </div>
  );
}
