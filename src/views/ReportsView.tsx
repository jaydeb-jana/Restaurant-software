import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Building2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  FileSpreadsheet,
  History,
  Landmark,
  Layers,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Package,
  Plus,
  ReceiptIndianRupee,
  RefreshCw,
  Scale,
  Search,
  ShoppingCart,
  Sparkles,
  Star,
  Trash2,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import type {
  AiChatMessage,
  AiReportSessionDetail,
  AiReportSessionSummary,
  CustomReportConfig,
  CustomReportRecord,
  GeneratedReportPayload,
  ReportCategoryMeta,
  ReportDatePreset,
  ReportDefinition,
} from '../lib/report-types';
import { ReportResultCard } from '../components/reports/ReportResultCard';
import { CustomReportBuilderModal } from '../components/reports/CustomReportBuilderModal';

type TopTab = 'catalogue' | 'custom' | 'ai';

interface CatalogueApiResponse {
  categories: ReportCategoryMeta[];
  reports: ReportDefinition[];
  branches: Array<{ id: number; name: string; city: string }>;
  restaurantName: string;
  currency: string;
  gstin: string;
  taxRatePercent: number;
  customReportCount: number;
  todayIso: string;
}

const DATE_PRESETS: Array<{ value: ReportDatePreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'this_week', label: 'This Week' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'this_quarter', label: 'This Quarter' },
  { value: 'financial_year', label: 'Financial Year (Apr–Today)' },
  { value: 'this_year', label: 'This Year' },
  { value: 'all_time', label: 'All Time' },
  { value: 'custom', label: 'Custom Dates' },
];

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  main_financial: Landmark,
  account_books: BookOpen,
  statements_of_accounts: Scale,
  inventory_books: Package,
  statements_of_inventory: Layers,
  exceptions: AlertTriangle,
  gst: ReceiptIndianRupee,
  sales: TrendingUp,
  purchase: ShoppingCart,
  payment: CreditCard,
  branches_ops: Building2,
  management_crm: Users,
};

const QUICK_CHAT_PROMPTS = [
  {
    id: 'compare',
    icon: TrendingUp,
    title: 'Sales vs Purchase & Profit',
    prompt: 'I need sale purchase report for this year also need profit this year',
    hint: 'Direct live report with sales, purchase & profit',
  },
  {
    id: 'gstr1',
    icon: ReceiptIndianRupee,
    title: 'GSTR-1 This Month',
    prompt: 'Generate GSTR-1 report for this month',
    hint: 'Tax summary and GST-ready invoice breakdown',
  },
  {
    id: 'combined_items',
    icon: ShoppingCart,
    title: 'Item Sale & Purchase Mix',
    prompt: 'product wise sale and purchase report for this month',
    hint: 'Compare sold menu items and purchased stock',
  },
  {
    id: 'advice',
    icon: Sparkles,
    title: 'Reduce Food Cost Tips',
    prompt: 'রেস্টুরেন্টের food cost কমানোর ৫টি বাস্তব উপায় বলো',
    hint: 'Normal chat advice in Bengali or English',
  },
];

const VOICE_LANGS = [
  { code: 'en-IN', label: 'EN' },
  { code: 'bn-IN', label: 'বাংলা' },
  { code: 'hi-IN', label: 'हिन्दी' },
];

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult:
    | ((event: { resultIndex?: number; results: ArrayLike<SpeechRecognitionResultLike> }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

function formatDisplayType(type: ReportDefinition['displayType']): string {
  if (type === 't_account') return 'T-Account';
  if (type === 'comparison') return 'Comparison';
  return 'Table';
}

function groupSessionsByDate(sessions: AiReportSessionSummary[]) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const weekAgo = Date.now() - 7 * 86400000;
  const groups: {
    today: AiReportSessionSummary[];
    week: AiReportSessionSummary[];
    earlier: AiReportSessionSummary[];
  } = { today: [], week: [], earlier: [] };
  for (const s of sessions) {
    const dayStr = s.lastMessageAt.slice(0, 10);
    const ts = new Date(s.lastMessageAt).getTime();
    if (dayStr === todayStr) groups.today.push(s);
    else if (ts >= weekAgo) groups.week.push(s);
    else groups.earlier.push(s);
  }
  return groups;
}

export const ReportsView: React.FC<{
  initialTab?: 'ai' | 'catalogue' | 'custom';
  embedded?: boolean;
}> = ({ initialTab = 'catalogue', embedded = false }) => {
  const { reportId: routeReportId } = useParams<{ reportId?: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);

  // Top-level mode: default to ready-made System Reports directory
  const [topTab, setTopTab] = useState<TopTab>(
    routeReportId ? 'catalogue' : initialTab
  );

  // Directory filters
  const [searchQuery, setSearchQuery] = useState('');

  // Viewer mode (null = directory, string/number = open report viewer)
  const [activeReportId, setActiveReportId] = useState<string | null>(
    routeReportId || null
  );
  const [activeCustomReportId, setActiveCustomReportId] = useState<number | null>(null);

  // Shared report filters
  const [preset, setPreset] = useState<ReportDatePreset>('this_month');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [branchId, setBranchId] = useState<number | null>(null);
  const [compareWithPrevious, setCompareWithPrevious] = useState(false);

  const [viewerReport, setViewerReport] = useState<GeneratedReportPayload | null>(null);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [viewerError, setViewerError] = useState<string | null>(null);

  // AI Chatbot state
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [lastReportContext, setLastReportContext] =
    useState<AiReportSessionDetail['lastReportContext']>(null);
  const [aiReportModal, setAiReportModal] = useState<GeneratedReportPayload | null>(null);
  const [promptInput, setPromptInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  // Voice input
  const [voiceLang, setVoiceLang] = useState('en-IN');
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceBaseTextRef = useRef('');
  const voiceLastCombinedRef = useRef('');
  const voiceCancelledRef = useRef(false);
  const voiceHadErrorRef = useRef(false);
  const voiceRestartCountRef = useRef(0);
  const voiceRestartTimerRef = useRef<number | null>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  // Custom Report Builder modal
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderSeed, setBuilderSeed] = useState<GeneratedReportPayload | null>(null);

  useEffect(() => {
    if (!routeReportId) {
      setTopTab(initialTab);
    }
  }, [initialTab, routeReportId]);

  useEffect(() => {
    if (topTab === 'ai') {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, aiLoading, topTab]);

  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [promptInput, topTab]);

  useEffect(() => {
    if (topTab !== 'ai') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [topTab]);

  useEffect(() => {
    return () => {
      voiceCancelledRef.current = true;
      if (voiceRestartTimerRef.current !== null) {
        window.clearTimeout(voiceRestartTimerRef.current);
        voiceRestartTimerRef.current = null;
      }
      try {
        recognitionRef.current?.abort?.();
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
      recognitionRef.current = null;
    };
  }, []);

  const { data: catalogueData, isLoading: catalogueLoading } = useQuery({
    queryKey: ['reports-catalogue'],
    queryFn: () => apiFetch<CatalogueApiResponse>('/api/reports/catalogue'),
    staleTime: 60_000,
  });

  const { data: customReportsData } = useQuery({
    queryKey: ['reports-custom'],
    queryFn: () => apiFetch<{ reports: CustomReportRecord[] }>('/api/reports/custom'),
  });

  const { data: sessionsData } = useQuery({
    queryKey: ['reports-sessions'],
    queryFn: () => apiFetch<{ sessions: AiReportSessionSummary[] }>('/api/reports/sessions'),
  });

  const categories = catalogueData?.categories || [];
  const reports = catalogueData?.reports || [];
  const branches = catalogueData?.branches || [];
  const customReports = customReportsData?.reports || [];
  const sessions = sessionsData?.sessions || [];
  const groupedSessions = useMemo(() => groupSessionsByDate(sessions), [sessions]);

  const reportById = useMemo(() => {
    const map = new Map<string, ReportDefinition>();
    for (const r of reports) map.set(r.id, r);
    return map;
  }, [reports]);

  const categoryById = useMemo(() => {
    const map = new Map<string, ReportCategoryMeta>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredSections = useMemo(() => {
    return categories
      .map((cat) => {
        const items = reports.filter((r) => {
          if (r.category !== cat.id) return false;
          if (!normalizedQuery) return true;
          return (
            r.title.toLowerCase().includes(normalizedQuery) ||
            (r.shortTitle || '').toLowerCase().includes(normalizedQuery) ||
            r.description.toLowerCase().includes(normalizedQuery) ||
            (r.subGroup || '').toLowerCase().includes(normalizedQuery) ||
            cat.label.toLowerCase().includes(normalizedQuery) ||
            r.keywords.some((k) => k.toLowerCase().includes(normalizedQuery))
          );
        });
        return { category: cat, items };
      })
      .filter((section) => section.items.length > 0);
  }, [categories, reports, normalizedQuery]);

  const totalFilteredCount = useMemo(
    () => filteredSections.reduce((sum, s) => sum + s.items.length, 0),
    [filteredSections]
  );

  const runReport = useCallback(
    async (opts?: {
      reportId?: string;
      customReportId?: number | null;
      preset?: ReportDatePreset;
      startDate?: string;
      endDate?: string;
      branchId?: number | null;
      compareWithPrevious?: boolean;
    }) => {
      const targetId = opts?.reportId ?? activeReportId;
      if (!targetId) return;
      const targetCustomId =
        opts?.customReportId !== undefined ? opts.customReportId : activeCustomReportId;
      const targetPreset = opts?.preset ?? preset;
      const targetStart = opts?.startDate ?? startDate;
      const targetEnd = opts?.endDate ?? endDate;
      const targetBranch = opts?.branchId !== undefined ? opts.branchId : branchId;
      const targetCompare =
        opts?.compareWithPrevious !== undefined ? opts.compareWithPrevious : compareWithPrevious;

      if (targetPreset === 'custom' && (!targetStart || !targetEnd)) {
        return;
      }

      setViewerLoading(true);
      setViewerError(null);
      try {
        const res = await apiFetch<{ report: GeneratedReportPayload }>('/api/reports/run', {
          method: 'POST',
          body: JSON.stringify({
            reportId: targetId,
            customReportId: targetCustomId || undefined,
            preset: targetPreset,
            startDate: targetPreset === 'custom' ? targetStart : null,
            endDate: targetPreset === 'custom' ? targetEnd : null,
            branchId: targetBranch,
            compareWithPrevious: targetCompare,
          }),
        });
        setViewerReport(res.report);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load report.';
        setViewerError(msg);
      } finally {
        setViewerLoading(false);
      }
    },
    [activeReportId, activeCustomReportId, preset, startDate, endDate, branchId, compareWithPrevious]
  );

  // Open report directly if route param specifies reportId
  useEffect(() => {
    if (routeReportId) {
      setActiveReportId(routeReportId);
      setActiveCustomReportId(null);
      setTopTab('catalogue');
      void runReport({ reportId: routeReportId, customReportId: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeReportId]);

  useEffect(() => {
    if (topTab === 'ai' && messages.length > 0) {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, aiLoading, topTab]);

  const handleOpenSystemReport = (id: string) => {
    setActiveReportId(id);
    setActiveCustomReportId(null);
    setViewerReport(null);
    setViewerError(null);
    void runReport({ reportId: id, customReportId: null });
  };

  const handleOpenCustomReport = (custom: CustomReportRecord) => {
    const baseId =
      custom.configJson.combineMode === 'product_sales_purchase'
        ? 'product_sales_purchase_combined'
        : custom.configJson.baseReportId || 'executive_summary';
    const nextPreset = custom.configJson.datePreset || 'this_month';
    const nextBranch = custom.configJson.branchId ?? null;
    const nextCompare = Boolean(custom.configJson.compareWithPrevious);

    setActiveReportId(baseId);
    setActiveCustomReportId(custom.id);
    setPreset(nextPreset);
    setBranchId(nextBranch);
    setCompareWithPrevious(nextCompare);
    setViewerReport(null);
    setViewerError(null);

    void runReport({
      reportId: baseId,
      customReportId: custom.id,
      preset: nextPreset,
      branchId: nextBranch,
      compareWithPrevious: nextCompare,
    });
  };

  const handleCloseViewer = () => {
    setActiveReportId(null);
    setActiveCustomReportId(null);
    setViewerReport(null);
    setViewerError(null);
    if (routeReportId) {
      navigate(embedded ? '/analytics?tab=reports' : '/reports', { replace: true });
    }
  };

  const handleToggleFavorite = async (custom: CustomReportRecord) => {
    try {
      await apiFetch(`/api/reports/custom/${custom.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isFavorite: !custom.isFavorite }),
      });
      await qc.invalidateQueries({ queryKey: ['reports-custom'] });
    } catch {
      addToast({ type: 'error', title: 'Could not update favorite status' });
    }
  };

  const handleDeleteCustom = async (custom: CustomReportRecord) => {
    try {
      await apiFetch(`/api/reports/custom/${custom.id}`, { method: 'DELETE' });
      if (activeCustomReportId === custom.id) {
        handleCloseViewer();
      }
      await qc.invalidateQueries({ queryKey: ['reports-custom'] });
      addToast({ type: 'success', title: 'Custom report deleted' });
    } catch {
      addToast({ type: 'error', title: 'Failed to delete custom report' });
    }
  };

  const handleSaveCustomReport = async (payload: {
    title: string;
    description: string;
    config: CustomReportConfig;
    isFavorite: boolean;
  }) => {
    const res = await apiFetch<{ report: CustomReportRecord }>('/api/reports/custom', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await qc.invalidateQueries({ queryKey: ['reports-custom'] });
    addToast({ type: 'success', title: `Saved "${res.report.title}"` });
  };

  const handleNewAiChat = () => {
    setSessionId(null);
    setMessages([]);
    setLastReportContext(null);
    setAiReportModal(null);
    setPromptInput('');
    setSessionsOpen(false);
    setTopTab('ai');
  };

  const handleLoadSession = async (id: number) => {
    try {
      const res = await apiFetch<{ session: AiReportSessionDetail }>(`/api/reports/sessions/${id}`);
      setSessionId(res.session.id);
      setMessages(res.session.messages || []);
      setLastReportContext(res.session.lastReportContext || null);
      setAiReportModal(null);
      setTopTab('ai');
      setSessionsOpen(false);
    } catch {
      addToast({ type: 'error', title: 'Could not open saved chat' });
    }
  };

  const handleDeleteSession = async (id: number) => {
    try {
      await apiFetch(`/api/reports/sessions/${id}`, { method: 'DELETE' });
      if (sessionId === id) {
        handleNewAiChat();
      }
      await qc.invalidateQueries({ queryKey: ['reports-sessions'] });
    } catch {
      addToast({ type: 'error', title: 'Failed to delete chat session' });
    }
  };

  const handleAskAi = async (customPrompt?: string, seedContextReport?: GeneratedReportPayload) => {
    const text = (customPrompt ?? promptInput).trim();
    if (!text || aiLoading) return;

    if (recognitionRef.current || voiceRestartTimerRef.current !== null) {
      voiceCancelledRef.current = true;
      if (voiceRestartTimerRef.current !== null) {
        window.clearTimeout(voiceRestartTimerRef.current);
        voiceRestartTimerRef.current = null;
      }
      try {
        recognitionRef.current?.abort?.();
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
      setListening(false);
    }

    const outgoingCtx = seedContextReport
      ? {
          reportId: seedContextReport.id,
          customReportId: seedContextReport.customReportId,
          datePreset: seedContextReport.period.preset,
          startDate: seedContextReport.period.startDate,
          endDate: seedContextReport.period.endDate,
          branchId: seedContextReport.period.branchId,
        }
      : lastReportContext;

    setTopTab('ai');
    setActiveReportId(null);
    setActiveCustomReportId(null);
    setPromptInput('');

    const optimisticUser: AiChatMessage = {
      id: `local-${Date.now()}`,
      role: 'user',
      text,
      at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);
    setAiLoading(true);

    try {
      const res = await apiFetch<{
        sessionId: number;
        sessionTitle: string;
        assistantMessage: AiChatMessage;
        lastReportContext: AiReportSessionDetail['lastReportContext'];
        savedCustomReport: { id: number; title: string } | null;
      }>('/api/reports/ai-ask', {
        method: 'POST',
        body: JSON.stringify({
          message: text,
          sessionId,
          activeReportContext: outgoingCtx || null,
        }),
      });

      setSessionId(res.sessionId);
      setLastReportContext(res.lastReportContext || null);
      setMessages((prev) => [...prev, res.assistantMessage]);

      if (res.savedCustomReport) {
        addToast({
          type: 'success',
          title: 'Auto-saved custom report',
          description: res.savedCustomReport.title,
        });
        await qc.invalidateQueries({ queryKey: ['reports-custom'] });
      }
      await qc.invalidateQueries({ queryKey: ['reports-sessions'] });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate AI report right now.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'error',
          text: msg,
          at: new Date().toISOString(),
        },
      ]);
    } finally {
      setAiLoading(false);
    }
  };

  const stopVoice = () => {
    voiceCancelledRef.current = true;
    if (voiceRestartTimerRef.current !== null) {
      window.clearTimeout(voiceRestartTimerRef.current);
      voiceRestartTimerRef.current = null;
    }
    const active = recognitionRef.current;
    recognitionRef.current = null;
    if (active) {
      try {
        active.stop();
      } catch {
        // Ignore stop errors
      }
    }
    setListening(false);
  };

  const startRecognitionSession = (SpeechRec: new () => SpeechRecognitionLike, lang: string) => {
    const rec = new SpeechRec();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = true;

    let sessionFinalText = '';

    rec.onresult = (event) => {
      if (voiceCancelledRef.current) return;
      voiceRestartCountRef.current = 0;
      let finalText = '';
      let interimText = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        const chunk = (result?.[0]?.transcript || '').trim();
        if (!chunk) continue;
        if (result.isFinal) {
          finalText = finalText ? `${finalText} ${chunk}` : chunk;
        } else {
          interimText = interimText ? `${interimText} ${chunk}` : chunk;
        }
      }
      sessionFinalText = finalText;
      const combined = [voiceBaseTextRef.current, finalText, interimText]
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trimStart();
      voiceLastCombinedRef.current = combined;
      setPromptInput(combined);
    };

    rec.onerror = (event) => {
      const code = event.error || '';
      if (code === 'no-speech' || code === 'aborted') {
        return;
      }
      voiceHadErrorRef.current = true;
      voiceCancelledRef.current = true;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        addToast({
          type: 'error',
          title: 'Microphone blocked — allow mic in browser site settings (lock icon)',
        });
      } else if (code === 'audio-capture') {
        addToast({ type: 'error', title: 'No microphone detected on this device' });
      } else if (code === 'network') {
        addToast({ type: 'error', title: 'Voice recognition needs an active internet connection' });
      } else {
        addToast({ type: 'error', title: 'Voice input stopped. Please try again.' });
      }
      recognitionRef.current = null;
      setListening(false);
    };

    rec.onend = () => {
      recognitionRef.current = null;
      if (sessionFinalText) {
        voiceBaseTextRef.current = [voiceBaseTextRef.current, sessionFinalText]
          .filter(Boolean)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
      } else if (voiceLastCombinedRef.current) {
        voiceBaseTextRef.current = voiceLastCombinedRef.current.trim();
      }

      if (
        !voiceCancelledRef.current &&
        !voiceHadErrorRef.current &&
        voiceRestartCountRef.current < 2
      ) {
        voiceRestartCountRef.current += 1;
        voiceRestartTimerRef.current = window.setTimeout(() => {
          voiceRestartTimerRef.current = null;
          if (!voiceCancelledRef.current && !voiceHadErrorRef.current) {
            startRecognitionSession(SpeechRec, lang);
          }
        }, 160);
        return;
      }
      setListening(false);
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      voiceHadErrorRef.current = true;
      setListening(false);
      addToast({ type: 'error', title: 'Could not start microphone. Please tap again.' });
    }
  };

  const toggleVoice = () => {
    if (listening && (recognitionRef.current || voiceRestartTimerRef.current !== null)) {
      stopVoice();
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      addToast({
        type: 'error',
        title: 'Voice input not supported in this browser. Try Chrome or Edge.',
      });
      return;
    }

    voiceCancelledRef.current = false;
    voiceHadErrorRef.current = false;
    voiceRestartCountRef.current = 0;
    voiceBaseTextRef.current = promptInput.trim();
    voiceLastCombinedRef.current = voiceBaseTextRef.current;

    startRecognitionSession(SpeechRec, voiceLang);
  };

  const activeDef = activeReportId ? reportById.get(activeReportId) : null;
  const activeCat = activeDef ? categoryById.get(activeDef.category) : null;
  const activeCustom = activeCustomReportId
    ? customReports.find((c) => c.id === activeCustomReportId) || null
    : null;

  const isViewingReport = Boolean(activeReportId) && topTab !== 'ai';

  const renderSessionRow = (s: AiReportSessionSummary) => (
    <div
      key={s.id}
      className={`group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs transition-colors min-w-0 ${
        sessionId === s.id
          ? 'bg-amber-100/80 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 font-semibold'
          : 'text-stone-700 dark:text-slate-300 hover:bg-stone-200/60 dark:hover:bg-slate-800/70'
      }`}
    >
      <button
        type="button"
        onClick={() => void handleLoadSession(s.id)}
        className="flex-1 flex items-center gap-2 text-left min-w-0"
      >
        <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-60" />
        <span className="truncate">{s.title}</span>
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void handleDeleteSession(s.id);
        }}
        className="p-1 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
        aria-label="Delete saved chat"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  return (
    <div className="space-y-4 min-w-0 max-w-full">

      {/* VIEW 1: ACTIVE REPORT VIEWER (opened from either System Reports or Custom Reports) */}
      {isViewingReport ? (
        <div className="space-y-3 min-w-0">
          <div>
            <button
              type="button"
              onClick={handleCloseViewer}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap transition-colors shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Reports</span>
            </button>
          </div>

          <div className="min-w-0">
            {viewerLoading && !viewerReport ? (
              <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26] py-20 flex flex-col items-center justify-center gap-2 text-sm text-stone-500 dark:text-stone-400">
                <Loader2 className="w-6 h-6 animate-spin text-amber-700" />
                <span>Loading report data...</span>
              </div>
            ) : viewerError ? (
              <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 text-sm text-rose-800 dark:text-rose-200">
                {viewerError}
              </div>
            ) : viewerReport ? (
              <ReportResultCard
                report={viewerReport}
                onAskAi={(prompt, rep) => void handleAskAi(prompt, rep)}
              />
            ) : null}
          </div>
        </div>
      ) : topTab === 'catalogue' ? (
        /* VIEW 2: FULL READY-MADE SYSTEM REPORTS DIRECTORY (NO AI REQUIRED) */
        <div className="space-y-4">
          {/* Search + AI Report Chat */}
          <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-3 sm:p-4">
            <div className="flex items-center gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search 68 reports — GST, Sales, Profit, Stock..."
                  className="w-full h-10 pl-9 pr-9 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-[#141A21] text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:border-amber-600 focus:bg-white dark:focus:bg-[#141A21]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setTopTab('ai')}
                className="inline-flex items-center gap-1.5 h-10 px-3.5 sm:px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Restocraft Business Ai</span>
              </button>
            </div>
          </div>

          {/* Directory Listing */}
          {catalogueLoading ? (
            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-12 flex flex-col items-center justify-center gap-2 text-sm text-stone-500">
              <Loader2 className="w-5 h-5 animate-spin text-amber-700" />
              <span>Loading ready-made system reports...</span>
            </div>
          ) : filteredSections.length === 0 ? (
            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm font-medium text-stone-800 dark:text-stone-200">
                No system report matched &ldquo;{searchQuery}&rdquo;
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Clear the filter to browse all {reports.length} built-in reports, or build a custom one with AI.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800"
                >
                  Show All Reports
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPromptInput(searchQuery);
                    setTopTab('ai');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Build Custom with AI</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-8 sm:space-y-10 pt-2">
              {normalizedQuery && (
                <div className="text-xs text-stone-500 dark:text-stone-400 px-1">
                  Showing{' '}
                  <span className="font-mono-num tabular-nums font-semibold text-stone-800 dark:text-stone-200">
                    {totalFilteredCount}
                  </span>{' '}
                  matching system reports
                </div>
              )}

              {filteredSections.map(({ category, items }) => {
                const CatIcon = CATEGORY_ICONS[category.id] || FileSpreadsheet;
                return (
                  <section key={category.id} className="space-y-3.5">
                    <div className="flex items-center justify-between gap-3 px-0.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-900/50 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                          <CatIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-[15px] font-semibold text-stone-900 dark:text-stone-100 truncate">
                            {category.label}
                          </h3>
                          <p className="text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5">
                            {category.description}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-mono-num tabular-nums text-stone-500 dark:text-stone-400 whitespace-nowrap shrink-0">
                        {items.length} {items.length === 1 ? 'report' : 'reports'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4">
                      {items.map((rep) => (
                        <button
                          key={rep.id}
                          type="button"
                          onClick={() => handleOpenSystemReport(rep.id)}
                          className="group text-left bg-white dark:bg-[#181F26] border border-stone-200/85 dark:border-stone-800 hover:border-amber-500/70 dark:hover:border-amber-600/70 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(28,25,23,0.03)] hover:shadow-[0_6px_16px_rgba(28,25,23,0.06)] dark:hover:shadow-[0_6px_16px_rgba(0,0,0,0.3)] transition-all duration-150 flex flex-col justify-between gap-3.5 min-w-0"
                        >
                          <div className="space-y-2 min-w-0">
                            <div className="flex items-start justify-between gap-3">
                              <span className="text-[15px] font-semibold leading-snug text-stone-900 dark:text-stone-100 group-hover:text-amber-800 dark:group-hover:text-amber-300 transition-colors">
                                {rep.title}
                              </span>
                              <span className="w-7 h-7 rounded-lg bg-stone-50 dark:bg-stone-800/70 group-hover:bg-amber-50 dark:group-hover:bg-amber-950/50 text-stone-400 group-hover:text-amber-700 dark:group-hover:text-amber-400 flex items-center justify-center shrink-0 transition-colors">
                                <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                              </span>
                            </div>
                            <p className="text-[13px] text-stone-500 dark:text-stone-400 leading-relaxed line-clamp-2">
                              {rep.description}
                            </p>
                          </div>

                          <div className="text-[11px] text-stone-400 dark:text-stone-500 flex items-center gap-1.5 flex-wrap pt-3 border-t border-stone-100 dark:border-stone-800/70">
                            <span>{formatDisplayType(rep.displayType)}</span>
                            {rep.supportsGstr1Json && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-700 dark:text-amber-400 font-medium">
                                  GSTR-1 JSON
                                </span>
                              </>
                            )}
                            {rep.supportsComparison && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Compare</span>
                              </>
                            )}
                            {rep.subGroup && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{rep.subGroup}</span>
                              </>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      ) : topTab === 'custom' ? (
        /* VIEW 3: SAVED CUSTOM REPORTS + MANUAL BUILDER */
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl px-4 sm:px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                Custom Reports
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                Your saved report views, combined metrics, and custom AI-generated reports.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTopTab('ai')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                <span>Create with AI</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBuilderSeed(null);
                  setBuilderOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Build Manually</span>
              </button>
            </div>
          </div>

          {customReports.length === 0 ? (
            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-10 sm:p-14 text-center space-y-3">
              <Layers className="w-8 h-8 text-stone-300 dark:text-stone-600 mx-auto" />
              <div className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                No custom reports saved yet
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto">
                Open any of the {reports.length || 68} ready-made system reports and click Save as Custom, build one manually, or describe a combined report using AI.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4">
              {customReports.map((c) => (
                <div
                  key={c.id}
                  className="bg-white dark:bg-[#181F26] border border-stone-200/85 dark:border-stone-800 hover:border-amber-500/70 dark:hover:border-amber-600/70 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(28,25,23,0.03)] hover:shadow-[0_6px_16px_rgba(28,25,23,0.06)] dark:hover:shadow-[0_6px_16px_rgba(0,0,0,0.3)] flex flex-col justify-between gap-3.5 transition-all duration-150"
                >
                  <button
                    type="button"
                    onClick={() => handleOpenCustomReport(c)}
                    className="text-left space-y-2 min-w-0"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-[15px] font-semibold text-stone-900 dark:text-stone-100 truncate">
                        {c.title}
                      </span>
                      <span className="w-7 h-7 rounded-lg bg-stone-50 dark:bg-stone-800/70 text-stone-400 flex items-center justify-center shrink-0">
                        <ChevronRight className="w-4 h-4" />
                      </span>
                    </div>
                    {c.description && (
                      <p className="text-[13px] text-stone-500 dark:text-stone-400 line-clamp-2 leading-relaxed">
                        {c.description}
                      </p>
                    )}
                    <div className="text-[11px] text-stone-400 dark:text-stone-500 flex items-center gap-1.5">
                      <span>{c.configJson.datePreset?.replace(/_/g, ' ') || 'This month'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{c.configJson.combineMode === 'product_sales_purchase' ? 'Combined' : 'Saved view'}</span>
                    </div>
                  </button>

                  <div className="flex items-center justify-between pt-3 border-t border-stone-100 dark:border-stone-800/70">
                    <button
                      type="button"
                      onClick={() => handleOpenCustomReport(c)}
                      className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                    >
                      Open Report
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleToggleFavorite(c)}
                        className={`p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 ${
                          c.isFavorite ? 'text-amber-600' : 'text-stone-400'
                        }`}
                        aria-label={c.isFavorite ? 'Unpin favorite' : 'Pin favorite'}
                      >
                        <Star className={`w-3.5 h-3.5 ${c.isFavorite ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteCustom(c)}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        aria-label="Delete custom report"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* VIEW 4: TRUE FULL-SCREEN AI CHATBOT WINDOW */
        <div className="fixed inset-0 z-40 bg-white dark:bg-[#181F26] flex flex-col w-full h-[100dvh] overflow-hidden">
          {/* Compact Single-Row Chat Header */}
          <div className="shrink-0 px-3 sm:px-5 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 border-b border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-2 bg-white dark:bg-[#181F26]">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setTopTab('catalogue')}
                className="inline-flex items-center justify-center gap-1.5 w-8 h-8 sm:w-auto sm:px-2.5 sm:py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap shrink-0 transition-colors"
                aria-label="Back to Reports"
              >
                <ArrowLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="hidden sm:inline">Reports</span>
              </button>
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800/60 flex items-center justify-center shrink-0">
                  <Sparkles className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                </div>
                <span className="text-[13px] sm:text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                  Restocraft Business Ai
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setSessionsOpen((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl border text-xs font-medium whitespace-nowrap transition-colors ${
                  sessionsOpen
                    ? 'border-amber-600/70 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                    : 'border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800'
                }`}
                aria-label="Chat history"
              >
                <History className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">History</span>
                {sessions.length > 0 && (
                  <span className="text-[11px] opacity-75 tabular-nums">({sessions.length})</span>
                )}
              </button>
              <button
                type="button"
                onClick={handleNewAiChat}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>New</span>
              </button>
            </div>
          </div>

          {/* Body: Optional History Sidebar + Message Feed + Pinned Composer */}
          <div className="flex-1 flex min-h-0 min-w-0 relative overflow-hidden">
            {/* Backdrop for mobile History bottom sheet (stays below top header) */}
            {sessionsOpen && (
              <div
                className="md:hidden absolute inset-0 z-20 bg-stone-950/30 backdrop-blur-[1px]"
                onClick={() => setSessionsOpen(false)}
                aria-hidden="true"
              />
            )}

            {/* Saved Chats Drawer (Bottom sheet on mobile, sidebar on desktop) */}
            {sessionsOpen && (
              <aside className="absolute inset-x-0 bottom-0 z-30 max-h-[75%] rounded-t-2xl border-t md:static md:inset-auto md:z-auto md:w-72 md:max-h-none md:rounded-none md:border-t-0 md:border-r border-stone-200 dark:border-stone-800 bg-white md:bg-stone-50 dark:bg-[#181F26] md:dark:bg-[#141A21] shadow-[0_-10px_30px_rgba(0,0,0,0.12)] md:shadow-none flex flex-col shrink-0">
                <div className="md:hidden shrink-0 flex justify-center pt-2.5 pb-0.5">
                  <div className="w-10 h-1 rounded-full bg-stone-300 dark:bg-stone-700" />
                </div>
                <div className="shrink-0 px-3.5 py-2.5 md:p-3 border-b border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-stone-800 dark:text-stone-100">
                    Chat History
                  </span>
                  <button
                    type="button"
                    onClick={() => setSessionsOpen(false)}
                    className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-800"
                    aria-label="Close history"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="shrink-0 p-2.5">
                  <button
                    type="button"
                    onClick={handleNewAiChat}
                    className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:border-amber-600/70 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                    <span>New Chat</span>
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto px-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-4">
                  {sessions.length === 0 ? (
                    <p className="text-xs text-stone-400 px-2 py-4 text-center">
                      No previous chats yet.
                    </p>
                  ) : (
                    <>
                      {groupedSessions.today.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[11px] font-medium text-stone-400 px-2">Today</div>
                          {groupedSessions.today.map(renderSessionRow)}
                        </div>
                      )}
                      {groupedSessions.week.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[11px] font-medium text-stone-400 px-2">
                            Last 7 Days
                          </div>
                          {groupedSessions.week.map(renderSessionRow)}
                        </div>
                      )}
                      {groupedSessions.earlier.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[11px] font-medium text-stone-400 px-2">
                            Earlier
                          </div>
                          {groupedSessions.earlier.map(renderSessionRow)}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </aside>
            )}

            {/* Main Chat Column: Scrollable Feed + Pinned Bottom Composer */}
            <div className="flex-1 flex flex-col min-h-0 min-w-0 w-full bg-[#F8F7F4] dark:bg-[#0F1419]">
              {/* Scrollable Message Area */}
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 sm:px-6 py-4 space-y-4">
                {messages.length === 0 ? (
                  <div className="min-h-full flex flex-col items-center justify-center py-4 sm:py-6">
                    <div className="w-full max-w-xl space-y-5">
                      <div className="text-center space-y-3">
                        <div className="w-12 h-12 rounded-2xl bg-amber-100/90 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/70 flex items-center justify-center mx-auto shadow-xs">
                          <Sparkles className="w-5 h-5 text-amber-700 dark:text-amber-400" />
                        </div>
                        <div className="space-y-1.5 px-2">
                          <h3 className="font-display text-[22px] sm:text-2xl font-semibold tracking-tight text-stone-900 dark:text-stone-100">
                            How can I help today?
                          </h3>
                          <p className="text-[13px] sm:text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto leading-relaxed">
                            Ask business questions or pull live reports in English, বাংলা, or हिन्दी.
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {QUICK_CHAT_PROMPTS.map((item) => {
                          const Icon = item.icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => void handleAskAi(item.prompt)}
                              className="group w-full text-left flex items-center gap-3 p-3.5 rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:border-amber-500/70 hover:shadow-sm active:scale-[0.99] transition-all min-w-0"
                            >
                              <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/60 flex items-center justify-center shrink-0">
                                <Icon className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                              </div>
                              <div className="flex-1 min-w-0 space-y-0.5">
                                <div className="text-[13px] font-semibold text-stone-900 dark:text-stone-100 leading-snug">
                                  {item.title}
                                </div>
                                <div className="text-[11.5px] text-stone-500 dark:text-stone-400 leading-snug">
                                  {item.hint}
                                </div>
                              </div>
                              <ChevronRight className="w-4 h-4 text-stone-300 dark:text-stone-600 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="w-full max-w-3xl mx-auto space-y-4 min-w-0">
                    {messages.map((msg, msgIdx) => {
                      const isLatestAssistant =
                        msg.role === 'assistant' && msgIdx === messages.length - 1;
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col min-w-0 w-full ${
                            msg.role === 'user' ? 'items-end' : 'items-start'
                          } gap-2`}
                        >
                          {/* Text Bubble */}
                          <div
                            className={`max-w-[88%] sm:max-w-[78%] min-w-0 rounded-2xl px-4 py-2.5 text-[14px] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${
                              msg.role === 'user'
                                ? 'bg-amber-700 text-white rounded-br-sm shadow-sm'
                                : msg.role === 'error'
                                ? 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded-bl-sm'
                                : 'bg-white dark:bg-[#181F26] border border-stone-200/90 dark:border-stone-800 text-stone-800 dark:text-stone-100 rounded-bl-sm shadow-xs'
                            }`}
                          >
                            {msg.text}
                          </div>

                          {/* Direct Report Cards (open full spacious modal viewer) */}
                          {msg.reports && msg.reports.length > 0 && (
                            <div className="w-full max-w-[94%] sm:max-w-[78%] min-w-0 space-y-2">
                              {msg.reports.map((card, idx) => (
                                <button
                                  key={`${card.reportId}-${idx}`}
                                  type="button"
                                  onClick={() => setAiReportModal(card.payload)}
                                  className="w-full min-w-0 text-left rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:border-amber-600/80 transition-colors p-3.5 shadow-xs space-y-2"
                                >
                                  <div className="flex items-start justify-between gap-3 min-w-0">
                                    <div className="flex items-start gap-2.5 min-w-0">
                                      <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/60 flex items-center justify-center shrink-0 mt-0.5">
                                        <FileSpreadsheet className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                                      </div>
                                      <div className="min-w-0">
                                        <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 break-words">
                                          {card.title}
                                        </div>
                                        <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 break-words">
                                          {card.periodLabel} · {card.rowCount} rows
                                        </div>
                                      </div>
                                    </div>
                                    <ChevronRight className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-1" />
                                  </div>

                                  {card.highlights && card.highlights.length > 0 && (
                                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-2 border-t border-stone-100 dark:border-stone-800/90">
                                      {card.highlights.slice(0, 2).map((h, hIdx) => (
                                        <div key={hIdx} className="min-w-0">
                                          <div className="text-[10px] uppercase tracking-wider text-stone-400 dark:text-stone-500">
                                            {h.label}
                                          </div>
                                          <div className="text-xs font-semibold font-mono-num tabular-nums text-stone-900 dark:text-stone-100">
                                            {h.value}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 pt-0.5">
                                    Open full report &amp; exports →
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Follow-up Suggestions (only on latest assistant message for clean UI) */}
                          {isLatestAssistant &&
                            msg.followUpSuggestions &&
                            msg.followUpSuggestions.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 max-w-[94%] sm:max-w-[78%] min-w-0 pt-0.5">
                                {msg.followUpSuggestions.slice(0, 3).map((sug, sIdx) => (
                                  <button
                                    key={sIdx}
                                    type="button"
                                    disabled={aiLoading}
                                    onClick={() => void handleAskAi(sug)}
                                    className="text-left text-xs px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-stone-700 dark:text-stone-300 hover:border-amber-600/70 hover:text-amber-800 dark:hover:text-amber-300 transition-colors break-words disabled:opacity-50"
                                  >
                                    {sug}
                                  </button>
                                ))}
                              </div>
                            )}
                        </div>
                      );
                    })}

                    {aiLoading && (
                      <div className="flex items-start">
                        <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl rounded-bl-sm border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] text-xs text-stone-500 dark:text-stone-400 shadow-xs">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-700 dark:text-amber-400" />
                          <span>Thinking...</span>
                        </div>
                      </div>
                    )}
                    <div ref={chatBottomRef} className="h-1" />
                  </div>
                )}
              </div>

              {/* Sleek Pinned Bottom Composer (maximizes chat space) */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAskAi();
                }}
                className="shrink-0 px-3 sm:px-5 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-[#F8F7F4] via-[#F8F7F4] to-[#F8F7F4]/90 dark:from-[#0F1419] dark:via-[#0F1419] dark:to-[#0F1419]/90"
              >
                <div
                  className={`max-w-3xl mx-auto rounded-2xl border bg-white dark:bg-[#181F26] transition-all px-3 pt-2.5 pb-2 flex flex-col gap-1.5 min-w-0 outline-none ${
                    listening
                      ? 'border-rose-400 dark:border-rose-500 shadow-[0_0_0_3px_rgba(244,63,94,0.14)]'
                      : 'border-stone-200 dark:border-stone-700 shadow-[0_2px_12px_rgba(0,0,0,0.05)] focus-within:border-amber-600 focus-within:shadow-[0_0_0_3px_rgba(217,119,6,0.14)]'
                  }`}
                >
                  <textarea
                    ref={composerRef}
                    rows={1}
                    value={promptInput}
                    onChange={(e) => setPromptInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleAskAi();
                      }
                    }}
                    placeholder={
                      listening
                        ? 'Listening... speak now'
                        : 'Ask a business question or request a report...'
                    }
                    className="w-full min-w-0 resize-none bg-transparent text-[15px] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none max-h-[140px] leading-relaxed py-0.5"
                  />
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`inline-flex items-center h-8 rounded-xl border transition-colors shrink-0 ${
                          listening
                            ? 'border-rose-300 dark:border-rose-500/70 bg-rose-50 dark:bg-rose-950/40'
                            : 'border-stone-200 dark:border-stone-700 bg-stone-50/80 dark:bg-[#141A21]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={toggleVoice}
                          className={`relative inline-flex items-center justify-center w-9 h-full rounded-l-[11px] focus:outline-none transition-colors shrink-0 ${
                            listening
                              ? 'bg-rose-100/70 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400'
                              : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                          }`}
                          aria-label={listening ? 'Stop voice input' : 'Voice input'}
                          title={listening ? 'Tap to stop' : 'Voice input'}
                        >
                          {listening ? (
                            <span
                              className="inline-flex items-center justify-center gap-[2.5px] h-4"
                              aria-hidden="true"
                            >
                              <span
                                className="rc-wave-bar bg-rose-600 dark:bg-rose-400"
                                style={{ animationDelay: '0ms' }}
                              />
                              <span
                                className="rc-wave-bar bg-rose-600 dark:bg-rose-400"
                                style={{ animationDelay: '160ms' }}
                              />
                              <span
                                className="rc-wave-bar bg-rose-600 dark:bg-rose-400"
                                style={{ animationDelay: '320ms' }}
                              />
                              <span
                                className="rc-wave-bar bg-rose-600 dark:bg-rose-400"
                                style={{ animationDelay: '120ms' }}
                              />
                            </span>
                          ) : (
                            <Mic className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <div
                          className={`w-px h-4 shrink-0 ${
                            listening
                              ? 'bg-rose-200 dark:bg-rose-800'
                              : 'bg-stone-200 dark:bg-stone-700'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="relative flex items-center h-full shrink-0">
                          <select
                            value={voiceLang}
                            onChange={(e) => {
                              if (listening) stopVoice();
                              setVoiceLang(e.target.value);
                            }}
                            aria-label="Voice language"
                            className="appearance-none h-full pl-2.5 pr-6 rounded-r-[11px] bg-transparent text-xs font-medium text-stone-700 dark:text-stone-300 focus:outline-none cursor-pointer"
                          >
                            {VOICE_LANGS.map((l) => (
                              <option key={l.code} value={l.code}>
                                {l.label}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            className={`w-3.5 h-3.5 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 ${
                              listening
                                ? 'text-rose-500 dark:text-rose-400'
                                : 'text-stone-400 dark:text-stone-500'
                            }`}
                            aria-hidden="true"
                          />
                        </div>
                      </div>

                      {listening && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 whitespace-nowrap truncate">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                          <span>Listening...</span>
                        </span>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={!promptInput.trim() || aiLoading}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-amber-700 hover:bg-amber-800 text-white shadow-xs disabled:bg-stone-200 dark:disabled:bg-stone-700 disabled:text-stone-400 dark:disabled:text-stone-500 disabled:shadow-none transition-colors shrink-0"
                      aria-label="Send message"
                    >
                      {aiLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <ArrowUp className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Spacious Report Viewer Modal for reports opened from AI Chat */}
      {aiReportModal && (
        <div
          className="fixed inset-0 z-[60] bg-stone-950/60 backdrop-blur-[2px] flex items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={aiReportModal.title}
        >
          <div className="bg-white dark:bg-[#181F26] w-full h-[100dvh] sm:h-auto sm:max-h-[94vh] sm:max-w-5xl rounded-none sm:rounded-2xl border-0 sm:border border-stone-200 dark:border-stone-800 shadow-2xl flex flex-col overflow-hidden">
            <div className="shrink-0 px-3 sm:px-5 py-3 border-b border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setAiReportModal(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 shrink-0 whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Chat</span>
                </button>
                <span className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                  {aiReportModal.title}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAiReportModal(null)}
                className="p-1.5 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 shrink-0"
                aria-label="Close report viewer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 sm:p-5 bg-[#F8F7F4] dark:bg-[#0F1419]">
              <ReportResultCard
                report={aiReportModal}
                onAskAi={(prompt, rep) => {
                  setAiReportModal(null);
                  void handleAskAi(prompt, rep);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Custom Report Builder Modal */}
      <CustomReportBuilderModal
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        catalogue={reports}
        branches={branches}
        seedReport={builderSeed}
        onSave={handleSaveCustomReport}
      />
    </div>
  );
};
