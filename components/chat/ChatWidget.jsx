'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import {
  CheckCircle2,
  SendHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import ChatProductCard from '@/components/chat/ChatProductCard';
import { useCart } from '@/components/providers/CartProvider';

const GUEST_CHAT_STORAGE_KEY = 'atelier_chat_guest_v1';
const LEGACY_SESSION_CHAT_KEY = 'atelier_chat_history_v1';
const MAX_LOCAL_MESSAGES = 40;

const STARTER_PROMPTS = [
  'Shirts under ₹1,500',
  'In-stock Size M',
  'Shipping & returns',
  'Size guide',
];

function createMessageId() {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeStoredList(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      (m) =>
        m &&
        typeof m === 'object' &&
        !m.isError &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0
    )
    .map((m) => ({
      id: typeof m.id === 'string' && m.id.trim() ? m.id : createMessageId(),
      role: m.role,
      content: m.content.trim(),
      products: Array.isArray(m.products) ? m.products.slice(0, 4) : [],
      disambiguation: m.disambiguation ?? null,
      actions: Array.isArray(m.actions) ? m.actions.slice(0, 10) : [],
      addedItems: Array.isArray(m.addedItems) ? m.addedItems.slice(0, 10) : [],
      disambiguationAdded: m.disambiguationAdded ?? null,
    }))
    .slice(-MAX_LOCAL_MESSAGES);
}

function readGuestChat() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return sanitizeStoredList(parsed);
  } catch {
    return [];
  }
}

function writeGuestChat(messages) {
  if (typeof window === 'undefined') return;
  try {
    const sanitized = sanitizeStoredList(messages);
    if (sanitized.length === 0) {
      window.localStorage.removeItem(GUEST_CHAT_STORAGE_KEY);
    } else {
      window.localStorage.setItem(
        GUEST_CHAT_STORAGE_KEY,
        JSON.stringify(sanitized)
      );
    }
  } catch {
    // Ignore storage quota/privacy errors
  }
}

function clearGuestChatStorage() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(GUEST_CHAT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export default function ChatWidget() {
  const pathname = usePathname() || '';
  const { data: session, status } = useSession();
  const { addItem, openDrawer, isOpen: isCartDrawerOpen } = useCart();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [retryAfter, setRetryAfter] = useState(0);
  const [pendingAddKey, setPendingAddKey] = useState('');
  const [addedKeys, setAddedKeys] = useState({});
  const messagesRef = useRef([]);
  const activeOwnerRef = useRef(null);
  const messagesEndRef = useRef(null);

  const userId = session?.user?.id || null;

  const persistMessages = useCallback(
    async (nextMessages) => {
      const sanitized = sanitizeStoredList(nextMessages);
      if (status === 'authenticated' && userId) {
        try {
          await fetch('/api/chat/history', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'replace',
              messages: sanitized,
            }),
          });
        } catch {
          // Ignore transient network errors; UI state remains intact
        }
      } else if (status === 'unauthenticated') {
        writeGuestChat(sanitized);
      }
    },
    [status, userId]
  );

  useEffect(() => {
    try {
      window.sessionStorage.removeItem(LEGACY_SESSION_CHAT_KEY);
    } catch {
      // Ignore sessionStorage cleanup errors
    }
  }, []);

  useEffect(() => {
    if (status === 'loading') return undefined;

    const targetOwner =
      status === 'authenticated' && userId ? `user:${userId}` : 'guest';

    if (activeOwnerRef.current === targetOwner) {
      return undefined;
    }

    // Immediately clear prior account/guest messages so no user ever sees another's chat
    activeOwnerRef.current = targetOwner;
    messagesRef.current = [];
    let cancelled = false;

    Promise.resolve().then(async () => {
      if (cancelled) return;
      setMessages([]);
      setAddedKeys({});
      setInput('');
      setRetryAfter(0);

      if (targetOwner === 'guest') {
        const guestMsgs = readGuestChat();
        if (cancelled) return;
        messagesRef.current = guestMsgs;
        setMessages(guestMsgs);
        return;
      }

      const guestMsgs = readGuestChat();
      if (guestMsgs.length > 0) {
        clearGuestChatStorage();
        try {
          const res = await fetch('/api/chat/history', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'merge',
              messages: guestMsgs,
            }),
          });
          if (!cancelled && res.ok) {
            const data = await res.json();
            const merged = sanitizeStoredList(data?.messages);
            messagesRef.current = merged;
            setMessages(merged);
            return;
          }
          // Restore guest messages locally if merge failed transiently
          if (!cancelled) {
            writeGuestChat(guestMsgs);
            messagesRef.current = guestMsgs;
            setMessages(guestMsgs);
          }
        } catch {
          if (!cancelled) {
            writeGuestChat(guestMsgs);
            messagesRef.current = guestMsgs;
            setMessages(guestMsgs);
          }
        }
        return;
      }

      try {
        const res = await fetch('/api/chat/history');
        if (!cancelled && res.ok) {
          const data = await res.json();
          const saved = sanitizeStoredList(data?.messages);
          messagesRef.current = saved;
          setMessages(saved);
        }
      } catch {
        // Ignore transient fetch errors on initial history load
      }
    });

    return () => {
      cancelled = true;
    };
  }, [status, userId]);

  useEffect(() => {
    if (!isOpen) return undefined;
    function onKeyDown(e) {
      if (e.key === 'Escape' && !isCartDrawerOpen) {
        setIsOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isCartDrawerOpen]);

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

  if (pathname?.startsWith('/admin') || pathname?.startsWith('/checkout')) {
    return null;
  }

  async function dispatchChatHistory(historyWithLatestUser) {
    setLoading(true);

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
        const errTurn = {
          id: createMessageId(),
          role: 'assistant',
          content:
            data?.reply ||
            'Unable to reach the assistant right now. Click Retry Request below, or browse all live inventory in Shop All.',
          products: [],
          disambiguation: null,
          actions: [],
          isError: true,
        };
        const nextWithErr = [...messagesRef.current, errTurn];
        messagesRef.current = nextWithErr;
        setMessages(nextWithErr);
        setLoading(false);
        return;
      }

      const actions = Array.isArray(data?.actions) ? data.actions : [];
      const executedAdds = [];
      for (const action of actions) {
        if (
          action?.type === 'ADD_TO_CART' &&
          action.payload?.productId &&
          action.payload?.sku
        ) {
          const payload = action.payload;
          const addKey = `${payload.productId}:${payload.sku}`;
          setPendingAddKey(addKey);
          try {
            await addItem(payload, { openDrawer: false });
            executedAdds.push({
              productId: payload.productId,
              sku: payload.sku,
              size: payload.size,
              color: payload.color,
              quantity: payload.quantity || 1,
            });
            setAddedKeys((prev) => ({ ...prev, [addKey]: true }));
          } finally {
            setPendingAddKey('');
          }
        }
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
        actions,
        addedItems: executedAdds,
        isError: false,
      };

      const nextMessages = [...messagesRef.current, assistantReply];
      messagesRef.current = nextMessages;
      setMessages(nextMessages);
      await persistMessages(nextMessages);
    } catch {
      const errTurn = {
        id: createMessageId(),
        role: 'assistant',
        content:
          'Unable to reach the assistant right now. Click Retry Request below, or browse all live inventory in Shop All.',
        products: [],
        disambiguation: null,
        actions: [],
        isError: true,
      };
      const nextWithErr = [...messagesRef.current, errTurn];
      messagesRef.current = nextWithErr;
      setMessages(nextWithErr);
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

    const nextHistory = [...messagesRef.current, userTurn];
    messagesRef.current = nextHistory;
    setMessages(nextHistory);
    setInput('');
    await persistMessages(nextHistory);
    await dispatchChatHistory(nextHistory);
  }

  async function handleRetryLastRequest() {
    if (loading || retryAfter > 0) return;
    const withoutTrailingErrors = [...messagesRef.current];
    while (
      withoutTrailingErrors.length > 0 &&
      withoutTrailingErrors[withoutTrailingErrors.length - 1].isError
    ) {
      withoutTrailingErrors.pop();
    }
    const hasUserTurn = withoutTrailingErrors.some((m) => m.role === 'user');
    if (!hasUserTurn) return;

    messagesRef.current = withoutTrailingErrors;
    setMessages(withoutTrailingErrors);
    await dispatchChatHistory(withoutTrailingErrors);
  }

  async function handleNewChat() {
    if (loading) return;
    messagesRef.current = [];
    setMessages([]);
    setAddedKeys({});
    setInput('');
    if (status === 'authenticated' && userId) {
      try {
        await fetch('/api/chat/history', { method: 'DELETE' });
      } catch {
        // Ignore transient errors
      }
    } else {
      clearGuestChatStorage();
    }
  }

  async function handleQuickAdd(product, variant) {
    if (!product || !variant || variant.availableStock <= 0) return;
    const addKey = `${product.productId}:${variant.sku}`;
    if (pendingAddKey) return;
    setPendingAddKey(addKey);
    try {
      await addItem(
        {
          productId: product.productId,
          sku: variant.sku,
          name: product.name,
          slug: product.slug,
          image: product.image || '',
          size: variant.size,
          color: variant.color,
          colorHex: variant.colorHex || '#0f172a',
          unitPrice: variant.price,
          availableStock: variant.availableStock,
          quantity: 1,
        },
        { openDrawer: false }
      );
      setAddedKeys((prev) => ({ ...prev, [addKey]: true }));
    } finally {
      setPendingAddKey('');
    }
  }

  async function handleDisambiguationSelect(msgId, disambiguation, option) {
    if (!disambiguation || !option || option.availableStock <= 0) return;
    const addKey = `${disambiguation.productId}:${option.sku}`;
    if (pendingAddKey) return;
    setPendingAddKey(addKey);
    try {
      await addItem(
        {
          productId: disambiguation.productId,
          sku: option.sku,
          name: disambiguation.name,
          slug: disambiguation.slug,
          image: disambiguation.image || '',
          size: option.size,
          color: option.color,
          colorHex: option.colorHex || '#0f172a',
          unitPrice: option.unitPrice,
          availableStock: option.availableStock,
          quantity: Math.min(
            disambiguation.quantity || 1,
            option.availableStock,
            10
          ),
        },
        { openDrawer: false }
      );
      setAddedKeys((prev) => ({ ...prev, [addKey]: true }));
      const nextMessages = messagesRef.current.map((m) =>
        m.id === msgId
          ? {
              ...m,
              disambiguationAdded: {
                sku: option.sku,
                size: option.size,
                color: option.color,
              },
            }
          : m
      );
      messagesRef.current = nextMessages;
      setMessages(nextMessages);
      await persistMessages(nextMessages);
    } finally {
      setPendingAddKey('');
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
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles
            className="h-4 w-4 shrink-0 text-slate-900"
            aria-hidden="true"
          />
          <h2 className="truncate text-base font-semibold leading-tight text-slate-900">
            Atelier Assistant
          </h2>
          <span className="hidden shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 sm:inline-flex">
            <span
              className="h-1.5 w-1.5 rounded-full bg-emerald-700"
              aria-hidden="true"
            />
            Live stock
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleNewChat}
            disabled={loading}
            aria-label="New Chat"
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:border-slate-900 hover:text-slate-900 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
          >
            + New Chat
          </button>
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
                  disabled={loading || retryAfter > 0}
                  onClick={() => submitPrompt(prompt)}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-900 transition hover:border-slate-900 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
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

            const inStockDisambiguationOptions = (
              msg.disambiguation?.options || []
            ).filter((v) => v.availableStock > 0);

            return (
              <div key={msg.id} className="space-y-2">
                <div className="max-w-[92%] rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-normal leading-relaxed text-slate-900">
                  {msg.content}
                </div>

                {Array.isArray(msg.addedItems) &&
                  msg.addedItems.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {msg.addedItems.map((added) => (
                        <div
                          key={`${added.productId}:${added.sku}`}
                          className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs text-emerald-800"
                        >
                          <CheckCircle2
                            className="h-4 w-4 shrink-0 text-emerald-700"
                            aria-hidden="true"
                          />
                          <span className="font-medium">
                            Added {added.size} · {added.color}
                          </span>
                          <button
                            type="button"
                            onClick={openDrawer}
                            className="inline-flex min-h-[44px] items-center px-1 text-xs font-semibold text-emerald-800 underline hover:text-emerald-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                          >
                            Open Bag
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                {inStockDisambiguationOptions.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-xs font-semibold text-slate-700">
                      Select an in-stock option:
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {inStockDisambiguationOptions.map((option) => {
                        const optKey = `${msg.disambiguation.productId}:${option.sku}`;
                        const isOptionSelected =
                          msg.disambiguationAdded?.sku === option.sku;
                        const isOptionAdding = pendingAddKey === optKey;
                        return (
                          <button
                            key={option.sku}
                            type="button"
                            disabled={Boolean(pendingAddKey)}
                            onClick={() =>
                              handleDisambiguationSelect(
                                msg.id,
                                msg.disambiguation,
                                option
                              )
                            }
                            aria-pressed={isOptionSelected}
                            className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                              isOptionSelected
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-200 bg-white text-slate-800 hover:border-slate-900'
                            }`}
                          >
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-300"
                              style={{
                                backgroundColor: option.colorHex || '#0f172a',
                              }}
                              aria-hidden="true"
                            />
                            <span>
                              {isOptionAdding
                                ? 'Adding...'
                                : `${option.color} · Size ${option.size}`}
                            </span>
                            {option.availableStock <= 5 && (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                                  isOptionSelected
                                    ? 'bg-amber-400/20 text-amber-200'
                                    : 'bg-amber-50 text-amber-700'
                                }`}
                              >
                                Only {option.availableStock} left
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {msg.disambiguationAdded && (
                      <div className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs text-emerald-800">
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-emerald-700"
                          aria-hidden="true"
                        />
                        <span className="font-medium">
                          Added {msg.disambiguationAdded.size} ·{' '}
                          {msg.disambiguationAdded.color}
                        </span>
                        <button
                          type="button"
                          onClick={openDrawer}
                          className="inline-flex min-h-[44px] items-center px-1 text-xs font-semibold text-emerald-800 underline hover:text-emerald-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                        >
                          Added · Open Bag
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {Array.isArray(msg.products) && msg.products.length > 0 && (
                  <div className="max-w-full space-y-2">
                    {msg.products.slice(0, 4).map((product) => (
                      <ChatProductCard
                        key={product.productId || product.slug}
                        product={product}
                        onQuickAdd={handleQuickAdd}
                        onOpenBag={openDrawer}
                        pendingAddKey={pendingAddKey}
                        addedKeys={addedKeys}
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
          className="border-t border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-800 tabular-nums"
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
