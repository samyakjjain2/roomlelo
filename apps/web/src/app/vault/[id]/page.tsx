'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BookCheck,
  CheckCircle2,
  FileSignature,
  Lock,
  ReceiptText,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { OfferLedgerResponse, OfferSummary } from '@roomrenter/contracts';
import { formatInrFromPaise } from '@roomrenter/geo-utils';
import { Badge, Button, Card } from '@roomrenter/ui';
import { useAuth } from '../../../lib/auth-context';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

export default function OfferVaultDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { user, ready, apiFetch } = useAuth();

  const [offer, setOffer] = useState<OfferSummary | null>(null);
  const [ledger, setLedger] = useState<OfferLedgerResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [ledgerError, setLedgerError] = useState(false);
  const [devHelpersEnabled, setDevHelpersEnabled] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [oRes, lRes] = await Promise.all([
        apiFetch(`/api/v1/offers/${id}`),
        apiFetch(`/api/v1/offers/${id}/ledger`),
      ]);
      if (oRes.ok) {
        setLoadError(null);
        setOffer((await oRes.json()) as OfferSummary);
      } else {
        setLoadError(oRes.status === 403 ? 'You do not have access to this offer.' : 'Offer not found.');
      }
      if (lRes.ok) {
        setLedgerError(false);
        setLedger((await lRes.json()) as OfferLedgerResponse);
      } else {
        setLedgerError(true);
      }
    } catch {
      setLoadError('Network error loading escrow vault.');
      setLedgerError(true);
    }
  }, [apiFetch, id]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    void loadAll();
    void fetch(`${API_BASE}/api/v1/health`)
      .then((r) => (r.ok ? r.json() : null))
      .then((h: { devHelpersEnabled?: boolean } | null) => {
        if (h?.devHelpersEnabled) setDevHelpersEnabled(true);
      })
      .catch(() => undefined);
  }, [loadAll, ready, router, user]);

  async function runAction(path: string, body?: object, msg?: string) {
    setBusy(true);
    setToast(null);
    try {
      const res = await apiFetch(path, {
        method: 'POST',
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const json = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) throw new Error(json.message ?? 'Request failed');
      if (msg) setToast(msg);
      await loadAll();
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  if (loadError && !offer) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 px-6 text-center">
        <p className="text-sm font-semibold text-slate-900">{loadError}</p>
        <Link href="/vault" className="text-xs font-semibold text-[#1e1b4b] hover:underline">
          ← Back to Escrow Vault
        </Link>
      </div>
    );
  }

  if (!ready || !offer) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading escrow vault...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-24 md:pb-12">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/vault" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
              <ArrowLeft className="h-4 w-4" />
              All Vaults
            </Link>
            <span className="text-slate-300">|</span>
            <span className="font-display text-sm font-bold text-slate-900">
              Escrow &amp; Move-In Vault
            </span>
          </div>
          <Badge tone={offer.status === 'settled' ? 'verified' : offer.status === 'disputed' ? 'danger' : 'live'}>
            {offer.status.replaceAll('_', ' ')}
          </Badge>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {toast && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-medium text-indigo-950">
            {toast}
          </div>
        )}

        {/* Top Summary */}
        <Card className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-indigo-800">
              <ShieldCheck className="h-4 w-4" />
              <span className="font-semibold">Listing atomically reserved — double-booking blocked</span>
            </div>
            <h1 className="mt-1 font-display text-xl font-bold text-slate-900">{offer.listingTitle}</h1>
            <p className="text-xs text-slate-500">
              {offer.propertyName} · {offer.locality} · Move-in {offer.moveInDate}
            </p>
          </div>
          <div className="text-right tabular-nums">
            <div className="text-xs text-slate-500">Escrow Token</div>
            <div className="font-display text-2xl font-bold text-slate-900">
              {formatInrFromPaise(offer.tokenPaise)}
            </div>
            <div className="text-[11px] text-slate-500">
              Rent {formatInrFromPaise(offer.agreedRentPaise)}/mo · Deposit {formatInrFromPaise(offer.agreedDepositPaise)}
            </div>
          </div>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Stepper Actions */}
          <Card className="space-y-4 p-5">
            <h2 className="font-display text-base font-bold text-slate-900">
              Transaction Lifecycle
            </h2>

            {/* 1. Pay Token Escrow */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Lock className="h-4 w-4 text-indigo-700" />
                  1. Pay Token into Regulated PA Escrow
                </span>
                {offer.pgPaymentId && <Badge tone="verified">Captured</Badge>}
              </div>
              {offer.status === 'accepted_awaiting_token' ? (
                devHelpersEnabled ? (
                  <Button
                    size="sm"
                    className="w-full"
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        `/api/v1/offers/${offer.id}/simulate-payment`,
                        undefined,
                        'HMAC-SHA256 webhook verified! Token held in PA escrow.',
                      )
                    }
                  >
                    Pay {formatInrFromPaise(offer.tokenPaise)} into Protected Escrow
                  </Button>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-900">
                    Online escrow checkout for <strong>{formatInrFromPaise(offer.tokenPaise)}</strong> opens via Razorpay once live merchant keys are activated. Unpaid holds auto-release after 15 minutes.
                  </div>
                )
              ) : (
                <p className="text-[11px] text-slate-500">
                  Payment Ref: <code className="font-mono">{offer.pgPaymentId ?? '—'}</code>
                </p>
              )}
            </div>

            {/* 2. Digital e-Agreement */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <FileSignature className="h-4 w-4 text-indigo-700" />
                  2. e-Stamp &amp; Aadhaar e-Sign Agreement
                </span>
                {offer.agreement && <Badge tone={offer.agreement.status === 'completed' ? 'verified' : 'live'}>{offer.agreement.status}</Badge>}
              </div>
              {!offer.agreement && (offer.status === 'token_paid_escrow' || offer.status === 'kyc_and_esign') && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      `/api/v1/offers/${offer.id}/agreement/init`,
                      undefined,
                      'Draft 11-month agreement generated with Madhya Pradesh e-Stamp ref!',
                    )
                  }
                >
                  Generate e-Agreement &amp; e-Stamp
                </Button>
              )}
              {offer.agreement && (
                <div className="space-y-2 text-[11px] text-slate-600">
                  <div>e-Stamp: <code className="font-mono font-semibold text-slate-900">{offer.agreement.estampRef}</code> · Police Verif: {offer.agreement.policeVerifStatus}</div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant={offer.agreement.seekerSigned ? 'secondary' : 'primary'}
                      disabled={busy || offer.agreement.seekerSigned || user?.id !== offer.seekerId}
                      onClick={() => void runAction(`/api/v1/offers/${offer.id}/agreement/sign`, { party: 'seeker' }, 'Seeker Aadhaar e-Sign recorded!')}
                    >
                      {offer.agreement.seekerSigned ? '✓ Seeker Signed' : 'e-Sign as Seeker'}
                    </Button>
                    <Button
                      size="sm"
                      variant={offer.agreement.landlordSigned ? 'secondary' : 'primary'}
                      disabled={busy || offer.agreement.landlordSigned || user?.id !== offer.landlordId}
                      onClick={() => void runAction(`/api/v1/offers/${offer.id}/agreement/sign`, { party: 'landlord' }, 'Landlord Aadhaar e-Sign recorded!')}
                    >
                      {offer.agreement.landlordSigned ? '✓ Landlord Signed' : 'e-Sign as Landlord'}
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* 3. Move-In OTP & Split Settlement (only after both parties e-sign) */}
            {offer.status === 'kyc_and_esign' && offer.agreement?.status === 'completed' && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                    <CheckCircle2 className="h-4 w-4 text-indigo-700" />
                    3. Move-In Handover OTP → Release Escrow
                  </span>
                  {offer.moveInOtp ? (
                    <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                      OTP: {offer.moveInOtp}
                    </span>
                  ) : user?.id === offer.seekerId ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          `/api/v1/offers/${offer.id}/regenerate-move-in-otp`,
                          undefined,
                          'Fresh 4-digit Move-In OTP generated.',
                        )
                      }
                      className="rounded bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-50"
                    >
                      Generate Fresh OTP
                    </button>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <input
                    aria-label="4-digit move-in OTP"
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder={offer.moveInOtp ?? '4-digit OTP'}
                    className="w-32 rounded-xl border border-slate-300 bg-white px-3 py-2 text-center font-mono text-sm font-bold"
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    className="flex-1"
                    disabled={busy}
                    onClick={() => {
                      const otp = (otpInput || offer.moveInOtp || '').trim();
                      if (!/^\d{4}$/.test(otp)) {
                        setToast('Enter the 4-digit Move-In OTP from the seeker.');
                        return;
                      }
                      void runAction(
                        `/api/v1/offers/${offer.id}/move-in-confirm`,
                        { otp },
                        'Escrow settled to Landlord + Platform + 18% GST & invoice issued!',
                      );
                    }}
                  >
                    Confirm Move-In &amp; Settle
                  </Button>
                </div>
              </div>
            )}

            {/* Dispute / Deposit Shield Refund */}
            {(offer.status === 'token_paid_escrow' || offer.status === 'kyc_and_esign' || offer.status === 'disputed') && (
              <div className="rounded-xl border border-red-200 bg-red-50/50 p-4 space-y-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-red-800">
                  <ShieldAlert className="h-4 w-4" />
                  Deposit Shield Dispute / Refund
                </span>
                {offer.status !== 'disputed' ? (
                  <div className="flex gap-2">
                    <input
                      aria-label="Dispute reason"
                      value={disputeReason}
                      onChange={(e) => setDisputeReason(e.target.value)}
                      placeholder="e.g. AC missing vs listing video"
                      className="flex-1 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          `/api/v1/offers/${offer.id}/dispute`,
                          { reason: disputeReason.trim() || 'Property mismatch at move-in' },
                          'Escrow payout frozen pending Trust & Safety review.',
                        )
                      }
                    >
                      Freeze
                    </Button>
                  </div>
                ) : (
                  <p className="text-[11px] text-red-700">Frozen: {offer.disputeReason}</p>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={
                    busy ||
                    ((offer.status === 'disputed' || offer.agreement?.status === 'completed') &&
                      !user?.roles.includes('admin') &&
                      !user?.roles.includes('trust_safety'))
                  }
                  onClick={() =>
                    void runAction(
                      `/api/v1/offers/${offer.id}/refund`,
                      undefined,
                      '100% Deposit Shield refund posted & listing restored to active!',
                    )
                  }
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Refund 100% Token &amp; Relist
                </Button>
              </div>
            )}
          </Card>

          {/* Right: GST Tax Invoice + Double-Entry Ledger */}
          <div className="space-y-5">
            {offer.invoice && (
              <Card className="space-y-3 border-emerald-200 p-5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900">
                    <ReceiptText className="h-4 w-4 text-emerald-600" />
                    GST Tax Invoice
                  </span>
                  <Badge tone="verified">{offer.invoice.invoiceNumber}</Badge>
                </div>
                <div className="space-y-1.5 rounded-xl bg-slate-50 p-3.5 text-xs tabular-nums">
                  <div className="flex justify-between text-slate-600">
                    <span>SAC Code</span>
                    <span className="font-mono">{offer.invoice.sacCode}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Taxable Brokerage Fee</span>
                    <span>{formatInrFromPaise(offer.invoice.taxablePaise, true)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>CGST (9%)</span>
                    <span>{formatInrFromPaise(offer.invoice.cgstPaise, true)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>SGST (9%)</span>
                    <span>{formatInrFromPaise(offer.invoice.sgstPaise, true)}</span>
                  </div>
                  <div className="mt-1 flex justify-between border-t border-slate-200 pt-1.5 font-bold text-slate-900">
                    <span>Total Invoice Value</span>
                    <span>{formatInrFromPaise(offer.invoice.totalPaise, true)}</span>
                  </div>
                </div>
              </Card>
            )}

            <Card className="space-y-3 p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900">
                  <BookCheck className="h-4 w-4 text-indigo-700" />
                  Immutable Double-Entry Ledger
                </span>
                {ledger ? (
                  <Badge tone={ledger.balanced ? 'verified' : 'danger'}>
                    {ledger.balanced ? 'BALANCED ✓' : 'UNBALANCED'}
                  </Badge>
                ) : ledgerError ? (
                  <Badge tone="danger">UNAVAILABLE</Badge>
                ) : (
                  <Badge tone="neutral">LOADING</Badge>
                )}
              </div>
              <div className="flex justify-between rounded-xl bg-slate-900 px-3.5 py-2 text-xs text-white tabular-nums">
                <span>Debits: {formatInrFromPaise(ledger?.totalDebitsPaise ?? 0, true)}</span>
                <span>Credits: {formatInrFromPaise(ledger?.totalCreditsPaise ?? 0, true)}</span>
              </div>

              {ledger && ledger.entries.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-1.5 pr-2">Account</th>
                        <th className="py-1.5 pr-2">Dir</th>
                        <th className="py-1.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ledger.entries.map((e) => (
                        <tr key={e.id} className="border-b border-slate-100 text-slate-700">
                          <td className="py-1.5 pr-2 font-mono">{e.accountCode}</td>
                          <td className="py-1.5 pr-2">
                            <span
                              className={`rounded px-1.5 py-0.5 font-semibold uppercase ${
                                e.direction === 'debit'
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-indigo-100 text-indigo-950'
                              }`}
                            >
                              {e.direction}
                            </span>
                          </td>
                          <td className="py-1.5 text-right font-semibold tabular-nums">
                            {formatInrFromPaise(e.amountPaise, true)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-slate-500">No ledger postings yet. Pay escrow token to post the first balanced journal.</p>
              )}
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
