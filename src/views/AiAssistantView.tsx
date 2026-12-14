import React, { useState } from 'react';
import { Sparkles, Send, ShieldCheck, ArrowUpRight } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { PageHeader, DataPanel } from '../components/ui/Primitives';

interface AdvisorMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  at: string;
  model?: string;
}

const SUGGESTED_QUESTIONS = [
  'Which food items sold the most by revenue and quantity?',
  'Which ingredients are running low and need immediate restocking?',
  'Summarize collected revenue, total expenses, and net margin.',
  'Which branch performed best across orders and revenue?',
  'Which dishes have the highest recipe food-cost percentage?',
  'What are guests saying in recent feedback ratings?',
];

export function AiAssistantView() {
  const addToast = useAppStore((s) => s.addToast);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<AdvisorMessage[]>([]);

  async function askAdvisor(promptText: string) {
    const trimmed = promptText.trim();
    if (trimmed.length < 2 || loading) return;

    const userMsg: AdvisorMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setQuestion('');
    setLoading(true);

    try {
      const res = await apiFetch<{
        answer: string;
        generatedAt: string;
        model: string;
      }>('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({ question: trimmed }),
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          at: new Date(res.generatedAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
          model: res.model,
        },
      ]);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Unable to reach AI advisor.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'error',
          text: errMsg,
          at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      addToast({ type: 'error', title: 'AI Advisor unavailable', description: errMsg });
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    askAdvisor(question);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Business Intelligence Advisor"
        description="Ask executive questions grounded strictly in your live restaurant sales, recipe food-cost, branch revenue, inventory stock, and guest feedback records."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Conversation Panel */}
        <div className="lg:col-span-8">
          <DataPanel
            title="Live Operational Briefing"
            subtitle="Read-only database analysis · Never alters prices, stock, or financial entries"
            noPadding
          >
            <div className="min-h-[400px] max-h-[540px] overflow-y-auto p-5 space-y-5">
              {messages.length === 0 ? (
                <div className="py-10 text-center max-w-lg mx-auto space-y-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                    Ask anything about your restaurant operations
                  </h3>
                  <p className="text-sm text-stone-500 dark:text-stone-400">
                    Every answer separates recorded facts from actionable recommendations using live PostgreSQL figures in INR (₹).
                  </p>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      m.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[92%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                        m.role === 'user'
                          ? 'bg-amber-700 text-white'
                          : m.role === 'error'
                          ? 'bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-300'
                          : 'bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 text-stone-800 dark:text-stone-200'
                      }`}
                    >
                      {m.text}
                    </div>
                    <span className="mt-1 text-[11px] text-stone-400 dark:text-stone-500 font-mono-num">
                      {m.role === 'user'
                        ? `You · ${m.at}`
                        : m.role === 'error'
                        ? `Notice · ${m.at}`
                        : `RestoCraft Advisor · ${m.at}`}
                    </span>
                  </div>
                ))
              )}

              {loading && (
                <div className="bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 rounded-xl p-4 space-y-2 max-w-md animate-pulse">
                  <div className="h-3.5 bg-stone-200 dark:bg-stone-700 rounded w-3/4" />
                  <div className="h-3.5 bg-stone-200 dark:bg-stone-700 rounded w-full" />
                  <div className="h-3.5 bg-stone-200 dark:bg-stone-700 rounded w-2/3" />
                </div>
              )}
            </div>

            <form
              onSubmit={handleSubmit}
              className="p-4 border-t border-stone-200 dark:border-stone-800 flex items-center gap-2.5 bg-stone-50/70 dark:bg-stone-900/30"
            >
              <label htmlFor="ai-question-input" className="sr-only">
                Ask a business question
              </label>
              <input
                id="ai-question-input"
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask about sales velocity, food-cost %, low stock, or branch comparison..."
                disabled={loading}
                className="flex-1 bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-700 rounded-lg px-3.5 py-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:border-amber-700"
              />
              <button
                type="submit"
                disabled={loading || question.trim().length < 2}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-sm font-medium transition-colors shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>Ask</span>
              </button>
            </form>
          </DataPanel>
        </div>

        {/* Executive Quick Prompts & Governance Sidebar */}
        <div className="lg:col-span-4 space-y-5">
          <DataPanel
            title="Executive Briefings"
            subtitle="Click any question to query live tenant metrics"
          >
            <div className="space-y-2">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={loading}
                  onClick={() => askAdvisor(q)}
                  className="w-full text-left px-3.5 py-2.5 rounded-lg border border-stone-200 dark:border-stone-800 hover:border-amber-700 dark:hover:border-amber-600 hover:bg-amber-50/40 dark:hover:bg-amber-950/20 text-xs font-medium text-stone-700 dark:text-stone-300 flex items-center justify-between gap-2 transition-colors disabled:opacity-50"
                >
                  <span>{q}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                </button>
              ))}
            </div>
          </DataPanel>

          <DataPanel title="Data Governance">
            <div className="flex items-start gap-3 text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <p className="font-medium text-stone-900 dark:text-stone-100">
                  Tenant-Isolated & Read-Only
                </p>
                <p>
                  Queries are scoped exclusively to your active restaurant workspace and compute metrics directly from PostgreSQL orders, payments, recipes, inventory, and expenses.
                </p>
              </div>
            </div>
          </DataPanel>
        </div>
      </div>
    </div>
  );
}
