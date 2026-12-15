'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  RotateCcw,
  SendHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import ChatProductCard from '@/components/chat/ChatProductCard';

const CHAT_HISTORY_STORAGE_KEY = 'atelier_chat_history_v1';

const STARTER_PROMPTS = [
  'Shirts under ₹1,500',
  'In-stock Size M',
  'Shipping & returns',
  'Size guide',
];

function createMessageId() {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function ChatWidget() {
  const pathname = usePathname() || '';
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [retryAfter, setRetryAfter] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
  const hydratedRef = useRef(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const raw = window.sessionStorage.getItem(CHAT_HISTORY_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setMessages(parsed.slice(-20));
          }
        }
      } catch {
        // Ignore malformed sessionStorage payloads
      } finally {
        hydratedRef.current = true;
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      window.sessionStorage.setItem(
        CHAT_HISTORY_STORAGE_KEY,
        JSON.stringify(messages.slice(-20))
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  useEffect(() => {
    if (!isOpen) return undefined;
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (retryAfter <= 0) return undefined;
    const timer = setInterval(() => {
      setRetryAfter((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [retryAfter]);

  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, isOpen]);

  if (pathname === '/checkout' || pathname.startsWith('/admin')) {
    return null;
  }

  async function dispatchChatHistory(historyWithLatestUser) {
    setLoading(true);
    setConfirmClear(false);

    const outboundMessages = historyWithLatestUser
      .filter(
        (m) => !m.isError && (m.role === 'user' || m.role === 'assistant')
      )
      .map((m) => ({
        role: m.role,
        content: String(m.content || '').trim(),
      }))
      .filter((m) => m.content.length > 0)
      .slice(-10);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: outboundMessages }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 429) {
        const seconds = Number(data?.retryAfterSeconds) || 60;
        setRetryAfter(seconds);
        setLoading(false);
        return;
      }

      if (!res.ok || data?.ok === false) {
        setMessages((prev) => [
          ...prev,
          {
            id: createMessageId(),
            role: 'assistant',
            content:
              data?.reply ||
              'Unable to reach the assistant right now. Click Retry Request below, or browse all live inventory in Shop All.',
            products: [],
            disambiguation: null,
            actions: [],
            isError: true,
          },
        ]);
        setLoading(false);
        return;
      }

      const assistantReply = {
        id: createMessageId(),
        role: 'assistant',
        content:
          data?.reply ||
          'Here is what I found from our live ATELIER inventory.',
        products: Array.isArray(data?.products)
          ? data.products.slice(0, 4)
          : [],
        disambiguation: data?.disambiguation || null,
        actions: Array.isArray(data?.actions) ? data.actions : [],
        isError: false,
      };

      setMessages((prev) => [...prev, assistantReply]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId(),
          role: 'assistant',
          content:
            'Unable to reach the assistant right now. Click Retry Request below, or browse all live inventory in Shop All.',
          products: [],
          disambiguation: null,
          actions: [],
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function submitPrompt(rawText) {
    const trimmed = String(rawText || '').trim();
    if (!trimmed || loading || retryAfter > 0) return;

    const userTurn = {
      id: createMessageId(),
      role: 'user',
      content: trimmed,
    };

    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);
    setInput('');
    await dispatchChatHistory(nextHistory);
  }

  async function handleRetryLastRequest() {
    if (loading || retryAfter > 0) return;
    const withoutTrailingErrors = [...messages];
    while (
      withoutTrailingErrors.length > 0 &&
      withoutTrailingErrors[withoutTrailingErrors.length - 1].isError
    ) {
      withoutTrailingErrors.pop();
    }
    const hasUserTurn = withoutTrailingErrors.some((m) => m.role === 'user');
    if (!hasUserTurn) return;

    setMessages(withoutTrailingErrors);
    await dispatchChatHistory(withoutTrailingErrors);
  }

  function handleClearConfirm() {
    setMessages([]);
    setConfirmClear(false);
    try {
      window.sessionStorage.removeItem(CHAT_HISTORY_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    submitPrompt(input);
  }

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="Open Atelier Assistant"
        className="fixed bottom-6 right-6 z-40 inline-flex h-12 min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-full bg-slate-900 px-4 text-sm font-semibold text-white shadow-lg transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
      >
        <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Atelier Assistant</span>
      </button>
    );
  }

  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-label="Atelier Assistant"
      className="fixed inset-0 z-40 flex h-[100dvh] w-full flex-col bg-white md:inset-auto md:bottom-6 md:right-6 md:h-[580px] md:max-h-[calc(100vh-48px)] md:w-[400px] md:max-w-[calc(100vw-32px)] md:overflow-hidden md:rounded-2xl md:border md:border-slate-200 md:shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="h-4 w-4 shrink-0 text-slate-900" aria-hidden="true" />
          <h2 className="truncate text-base font-semibold leading-tight text-slate-900">
            Atelier Assistant
          </h2>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">
            <span
              className="h-1.5 w-1.5 rounded-full bg-emerald-700"
              aria-hidden="true"
            />
            Live stock
          </span>
        </div>

        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClear((prev) => !prev)}
              aria-label="Clear chat"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-200/70 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Close chat"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-200/70 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Inline Clear Confirmation */}
      {confirmClear && (
        <div className="flex items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2">
          <span className="text-xs font-semibold text-rose-800">
            Clear conversation?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClearConfirm}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-rose-700 px-3 text-xs font-semibold text-white transition hover:bg-rose-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
            >
              Confirm Clear
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:border-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
            >
              Keep Chat
            </button>
          </div>
        </div>
      )}

      {/* Message Stream */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-6">
            <p className="text-xs font-semibold leading-tight tracking-wider text-slate-500">
              ATELIER AI
            </p>
            <h3 className="mt-1 text-xl font-semibold leading-tight text-slate-900">
              How can I style you today?
            </h3>
            <p className="mt-2 text-sm font-normal leading-relaxed text-slate-600">
              Ask for live in-stock apparel by size, color, or INR budget—or
              pick a quick prompt below to start.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => submitPrompt(prompt)}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-900 transition hover:border-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-normal leading-relaxed text-white">
                    {msg.content}
                  </div>
                </div>
              );
            }

            if (msg.isError) {
              return (
                <div
                  key={msg.id}
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
                >
                  <p className="leading-relaxed">
                    Unable to reach the assistant right now. Click Retry Request
                    below, or browse all live inventory in Shop All.
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRetryLastRequest}
                      disabled={loading || retryAfter > 0}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                    >
                      Retry Request
                    </button>
                    <Link
                      href="/products"
                      className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:border-slate-900 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                    >
                      Browse Shop All
                    </Link>
                  </div>
                </div>
              );
            }

            return (
              <div key={msg.id} className="space-y-2">
                <div className="max-w-[92%] rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-normal leading-relaxed text-slate-900">
                  {msg.content}
                </div>

                {Array.isArray(msg.products) && msg.products.length > 0 && (
                  <div className="max-w-full space-y-2">
                    {msg.products.slice(0, 4).map((product) => (
                      <ChatProductCard
                        key={product.productId || product.slug}
                        product={product}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}

        {loading && (
          <div
            aria-live="polite"
            className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-600"
          >
            <span className="inline-flex gap-1" aria-hidden="true">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-slate-400" />
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-slate-400" />
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-slate-400" />
            </span>
            <span>Checking live inventory...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Rate-Limit Banner */}
      {retryAfter > 0 && (
        <div
          role="alert"
          className="border-t border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 tabular-nums"
        >
          Message limit reached (20 requests per 10 minutes). You can send your
          next message in {retryAfter}s.
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleFormSubmit}
        className="flex min-h-[48px] items-center gap-2 border-t border-slate-200 bg-slate-50 p-4"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={1000}
          disabled={loading || retryAfter > 0}
          aria-label="Message Atelier Assistant"
          placeholder="Ask about shirts, sizes, or shipping..."
          className="min-h-[44px] flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 disabled:bg-slate-100"
        />
        <button
          type="submit"
          disabled={loading || retryAfter > 0 || !input.trim()}
          aria-label="Send Message"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg bg-slate-900 text-white transition hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
        >
          <SendHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
