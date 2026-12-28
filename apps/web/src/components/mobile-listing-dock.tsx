'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { MessageSquare } from 'lucide-react';
import type { ChatThreadSummary } from '@roomrenter/contracts';
import { formatInrFromPaise } from '@roomrenter/geo-utils';
import { useAuth } from '../lib/auth-context';

interface MobileListingDockProps {
  listingId: string;
  trueMonthlyPaise: number;
  electricityLabel: string;
  instantVisitReady: boolean;
}

export function MobileListingDock({
  listingId,
  trueMonthlyPaise,
  electricityLabel,
  instantVisitReady,
}: MobileListingDockProps) {
  const router = useRouter();
  const { user, apiFetch } = useAuth();
  const [chatBusy, setChatBusy] = useState(false);

  const redirectToLogin = () => {
    const next = typeof window !== 'undefined' ? window.location.pathname : '/';
    router.push(`/login?next=${encodeURIComponent(next)}`);
  };

  async function handleQuickChat() {
    if (!user) {
      redirectToLogin();
      return;
    }
    if (chatBusy) return;
    setChatBusy(true);
    try {
      const res = await apiFetch('/api/v1/chats', {
        method: 'POST',
        body: JSON.stringify({ listingId }),
      });
      if (res.ok) {
        const thread = (await res.json()) as ChatThreadSummary;
        router.push(`/inbox?thread=${thread.id}`);
      } else {
        document.getElementById('listing-actions-card')?.scrollIntoView({ behavior: 'smooth' });
      }
    } catch {
      document.getElementById('listing-actions-card')?.scrollIntoView({ behavior: 'smooth' });
    } finally {
      setChatBusy(false);
    }
  }

  function handleBookVisit() {
    if (!user) {
      redirectToLogin();
      return;
    }
    window.dispatchEvent(new CustomEvent('roomlelo:open-visit-modal'));
  }

  return (
    <div className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] inset-x-0 z-30 border-t border-slate-900/10 bg-white/95 px-3.5 py-2.5 shadow-[0_-8px_24px_-12px_rgba(14,23,38,0.16)] backdrop-blur-md md:hidden">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2.5">
        <div className="min-w-0 tabular-nums">
          <div className="truncate font-display text-base font-extrabold leading-tight text-slate-950">
            {formatInrFromPaise(trueMonthlyPaise)}
            <span className="text-[11px] font-medium text-slate-600">/mo</span>
          </div>
          <div className="truncate text-[10px] font-medium text-slate-600">{electricityLabel}</div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={chatBusy}
            onClick={() => void handleQuickChat()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 active:scale-[0.98] disabled:opacity-60"
          >
            <MessageSquare className="h-3.5 w-3.5 text-[#312e81]" />
            Chat
          </button>
          <button
            type="button"
            onClick={handleBookVisit}
            className="inline-flex h-10 items-center rounded-xl bg-[#312e81] px-4 text-xs font-bold text-white shadow-sm active:scale-[0.98]"
          >
            {instantVisitReady ? 'Visit Now' : 'Book Visit'}
          </button>
        </div>
      </div>
    </div>
  );
}
