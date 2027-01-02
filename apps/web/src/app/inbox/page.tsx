'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Home,
  MessageSquare,
  PhoneCall,
  PhoneOff,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatThreadSummary,
  MaskedCallLog,
} from '@roomrenter/contracts';
import { Badge, Button, Card } from '@roomrenter/ui';
import { useAuth } from '../../lib/auth-context';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

function InboxContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, ready, apiFetch } = useAuth();

  const [tab, setTab] = useState<'chats' | 'calls'>('chats');
  const [mobileShowChat, setMobileShowChat] = useState(() => Boolean(searchParams.get('thread')));
  const [threads, setThreads] = useState<ChatThreadSummary[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(
    searchParams.get('thread'),
  );
  const [activeThread, setActiveThread] = useState<ChatThreadSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const [callLogs, setCallLogs] = useState<MaskedCallLog[]>([]);
  const [activeCall, setActiveCall] = useState<MaskedCallLog | null>(null);
  const callStartedAtRef = useRef<number | null>(null);
  const activeThreadIdRef = useRef<string | null>(activeThreadId);
  const [toast, setToast] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const loadThreads = useCallback(async () => {
    try {
      const [tRes, cRes] = await Promise.all([
        apiFetch('/api/v1/chats'),
        apiFetch('/api/v1/calls/logs'),
      ]);
      if (tRes.ok) {
        const list = (await tRes.json()) as ChatThreadSummary[];
        setThreads(list);
        setActiveThreadId((prev) => prev ?? list[0]?.id ?? null);
      } else {
        setToast('Could not load conversations right now.');
      }
      if (cRes.ok) setCallLogs((await cRes.json()) as MaskedCallLog[]);
    } catch {
      setToast('Could not load inbox right now. Please try again.');
    }
  }, [apiFetch]);

  const loadMessages = useCallback(
    async (threadId: string) => {
      const reqThreadId = threadId;
      try {
        const res = await apiFetch(`/api/v1/chats/${threadId}/messages`);
        if (res.ok && activeThreadIdRef.current === reqThreadId) {
          const body = (await res.json()) as {
            thread: ChatThreadSummary;
            messages: ChatMessage[];
          };
          setActiveThread(body.thread);
          setMessages(body.messages);
        } else if (!res.ok && activeThreadIdRef.current === reqThreadId) {
          setToast('Could not load messages for this conversation.');
        }
      } catch {
        // leave current messages intact on transient error
      }
    },
    [apiFetch],
  );

  useEffect(() => {
    const qThread = searchParams.get('thread');
    if (qThread && qThread !== activeThreadIdRef.current) {
      setActiveThreadId(qThread);
      setMobileShowChat(true);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      const next = typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/inbox';
      router.replace(`/login?next=${encodeURIComponent(next)}`);
      return;
    }
    void loadThreads();
  }, [loadThreads, ready, router, user]);

  const userId = user?.id ?? null;

  useEffect(() => {
    activeThreadIdRef.current = activeThreadId;
    if (!activeThreadId || !userId) return;
    setActiveThread(null);
    setMessages([]);
    void loadMessages(activeThreadId);

    let closed = false;
    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let errCount = 0;

    const connectSse = async () => {
      if (closed) return;
      try {
        const tRes = await apiFetch('/api/v1/auth/sse-ticket', { method: 'POST' });
        if (!tRes.ok || closed) return;
        const { ticket } = (await tRes.json()) as { ticket: string };
        if (closed || !ticket) return;

        es = new EventSource(
          `${API_BASE}/api/v1/chats/${activeThreadId}/stream?token=${encodeURIComponent(ticket)}`,
        );
        es.onopen = () => {
          errCount = 0;
        };
        es.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data) as ChatMessage;
            if (!msg || typeof msg.id !== 'string') return;
            setMessages((prev) =>
              prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
            );
          } catch {
            // ignore keepalive pings or malformed payloads
          }
        };
        es.onerror = () => {
          es?.close();
          es = null;
          errCount += 1;
          void loadMessages(activeThreadId);
          if (!closed && errCount <= 5) {
            reconnectTimer = setTimeout(() => {
              void connectSse();
            }, Math.min(15000, errCount * 3000));
          }
        };
      } catch {
        // Fallback: messages still loaded via REST
      }
    };

    void connectSse();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      es?.close();
    };
  }, [activeThreadId, apiFetch, loadMessages, userId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  async function handleSend(e?: React.FormEvent, customText?: string) {
    if (e) e.preventDefault();
    if (sending) return;
    const text = (customText ?? draft).trim();
    if (!text || !activeThreadId) return;
    setSending(true);
    try {
      const res = await apiFetch(`/api/v1/chats/${activeThreadId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: text }),
      });
      if (res.ok) {
        const msg = (await res.json()) as ChatMessage;
        setMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
        );
        if (!customText) setDraft('');
        setToast(null);
        void loadThreads();
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setToast(b.message ?? 'Could not send message.');
      }
    } catch {
      setToast('Network error sending message.');
    } finally {
      setSending(false);
    }
  }

  async function handleSafeCall() {
    if (!activeThread) return;
    setToast(null);
    try {
      const res = await apiFetch('/api/v1/calls/masked-bridge', {
        method: 'POST',
        body: JSON.stringify({ listingId: activeThread.listingId, threadId: activeThread.id }),
      });
      if (res.ok) {
        const call = (await res.json()) as MaskedCallLog;
        callStartedAtRef.current = Date.now();
        setActiveCall(call);
        setCallLogs((prev) => [call, ...prev]);
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setToast(b.message ?? 'Could not initiate masked call.');
      }
    } catch {
      setToast('Network error initiating masked call.');
    }
  }

  async function handleHangUp() {
    if (!activeCall) return;
    const callId = activeCall.id;
    const elapsedSec = callStartedAtRef.current
      ? Math.max(1, Math.round((Date.now() - callStartedAtRef.current) / 1000))
      : 0;
    callStartedAtRef.current = null;
    setActiveCall(null);
    try {
      const res = await apiFetch(`/api/v1/calls/${callId}/end`, {
        method: 'POST',
        body: JSON.stringify({ durationSec: elapsedSec }),
      });
      if (res.ok) {
        await loadThreads();
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setToast(b.message ?? 'Call closed locally.');
      }
    } catch {
      setToast('Call closed locally.');
    }
  }

  if (!ready || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading inbox...
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100dvh-4rem-env(safe-area-inset-bottom))] flex-col overflow-hidden bg-slate-50 md:h-[100dvh]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <Link href="/explore" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
              <ArrowLeft className="h-4 w-4" />
              Explore
            </Link>
            <span className="text-slate-300">|</span>
            <h1 className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-indigo-800" />
              Safe Inbox &amp; Masked Calls
            </h1>
          </div>
          <Link
            href="/"
            aria-label="KamraLelo Home"
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#312e81] text-white"
          >
            <Home className="h-4 w-4" />
          </Link>
        </div>
      </header>

      {toast && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-900">
          {toast}
        </div>
      )}

      <div className="mx-auto grid w-full max-w-6xl flex-1 overflow-hidden border-x border-slate-200 bg-white lg:grid-cols-[320px_1fr]">
        {/* Left Sidebar */}
        <aside
          className={`flex flex-col overflow-y-auto border-r border-slate-200 bg-slate-50/70 ${
            mobileShowChat ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="flex gap-1 border-b border-slate-200 p-2.5">
            <button
              type="button"
              onClick={() => setTab('chats')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold ${tab === 'chats' ? 'bg-white text-indigo-800 shadow-sm' : 'text-slate-500'
                }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Chats ({threads.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('calls')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold ${tab === 'calls' ? 'bg-white text-indigo-800 shadow-sm' : 'text-slate-500'
                }`}
            >
              <PhoneCall className="h-3.5 w-3.5" />
              Calls ({callLogs.length})
            </button>
          </div>

          {tab === 'chats' ? (
            <div className="divide-y divide-slate-200">
              {threads.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-500">
                  No chats yet. Open any listing and tap Chat &amp; Safe Call.
                </div>
              )}
              {threads.map((t) => {
                const active = t.id === activeThreadId;
                const otherName = t.seekerId === user.id ? t.landlordName : t.seekerName;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveThreadId(t.id);
                      setMobileShowChat(true);
                    }}
                    className={`w-full space-y-1 p-3.5 text-left transition ${active ? 'bg-indigo-50' : 'hover:bg-white'
                      }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">{otherName}</span>
                      {t.redactedCount > 0 && (
                        <Badge tone="warning">
                          <ShieldAlert className="h-2.5 w-2.5" />
                          {t.redactedCount}
                        </Badge>
                      )}
                    </div>
                    <div className="truncate text-[11px] font-medium text-indigo-800">
                      {t.listingTitle}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">
                      {t.lastMessagePreview ?? 'Start chatting securely'}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {callLogs.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-500">
                  No masked calls logged yet.
                </div>
              )}
              {callLogs.map((c) => (
                <div key={c.id} className="space-y-1 p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{c.counterpartyName}</span>
                    <Badge tone={c.status === 'completed' ? 'verified' : 'live'}>
                      {c.status}
                    </Badge>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    via <code className="font-mono">{c.virtualNumber}</code>
                    {c.durationSec > 0 ? ` · ${c.durationSec}s` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* Right Chat Room */}
        <main
          className={`flex flex-col overflow-hidden ${
            mobileShowChat ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!activeThread ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center text-sm text-slate-500">
              <p>Select a conversation to start chatting securely.</p>
              <button
                type="button"
                onClick={() => setMobileShowChat(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 lg:hidden"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to conversations
              </button>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-3 sm:gap-3 sm:px-4">
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    aria-label="Back to chats"
                    onClick={() => setMobileShowChat(false)}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="min-w-0">
                    <div className="truncate font-display text-sm font-bold text-slate-900">
                      {activeThread.listingTitle}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">
                      {activeThread.locality} · Anti-Leakage Masking Active
                    </div>
                  </div>
                </div>
                <Button size="sm" variant="primary" className="shrink-0" onClick={() => void handleSafeCall()}>
                  <PhoneCall className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Safe Call (Masked)</span>
                  <span className="sm:hidden">Call</span>
                </Button>
              </div>

              {/* Active Masked Call Card */}
              {activeCall && (
                <div className="flex items-center justify-between border-b border-indigo-200 bg-indigo-700 px-4 py-2.5 text-xs text-white">
                  <div className="flex items-center gap-2">
                    <PhoneCall className="h-4 w-4 animate-pulse" />
                    <span>
                      Bridging to <strong>{activeCall.counterpartyName}</strong> via{' '}
                      <code className="rounded bg-white/15 px-1.5 py-0.5 font-mono">
                        {activeCall.virtualNumber}
                      </code>{' '}
                      (real phone hidden)
                    </span>
                  </div>
                  <Button size="sm" variant="accent" onClick={() => void handleHangUp()}>
                    <PhoneOff className="h-3.5 w-3.5" />
                    End Call
                  </Button>
                </div>
              )}

              {/* Anti-Leakage Shield Banner */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-[11px] text-amber-900">
                <span className="flex items-center gap-1.5 font-medium">
                  <ShieldCheck className="h-3.5 w-3.5 text-amber-700" />
                  Phone numbers, spelled digits, emails, UPI IDs &amp; WA links auto-mask until booking.
                </span>
              </div>

              {/* Messages */}
              <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/50 p-4">
                {messages.map((m) => {
                  const mine = m.senderId === user.id;
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                    >
                      <span className="mb-0.5 text-[10px] font-medium text-slate-600">
                        {mine ? 'You' : m.senderName}
                      </span>
                      <div
                        className={`max-w-md rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${mine
                          ? 'rounded-tr-sm bg-indigo-700 text-white'
                          : 'rounded-tl-sm border border-slate-200 bg-white text-slate-900'
                          }`}
                      >
                        <p>{m.body}</p>
                        {m.wasRedacted && (
                          <div
                            className={`mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${mine
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-amber-100 text-amber-900'
                              }`}
                          >
                            <ShieldAlert className="h-3 w-3" />
                            Auto-redacted: {m.redactionReasons.join(', ')}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>

              {/* Composer */}
              <form
                onSubmit={(e) => void handleSend(e)}
                className="flex items-center gap-2 border-t border-slate-200 bg-white p-3"
              >
                <input
                  value={draft}
                  aria-label="Type a message"
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Ask about move-in date, rules, parking..."
                  className="min-w-0 flex-1 rounded-full border border-slate-300 bg-slate-50 px-4 py-2 text-sm text-slate-900 focus:border-[#312e81] focus:bg-white"
                />
                <Button type="submit" variant="primary" size="md" disabled={sending || !draft.trim()}>
                  <Send className="h-4 w-4" />
                  Send
                </Button>
              </form>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default function InboxPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading safe inbox...
        </div>
      }
    >
      <InboxContent />
    </Suspense>
  );
}
