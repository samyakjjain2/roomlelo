'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpRight,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Heart,
  Home,
  Lock,
  LogOut,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { ConsentPurpose, ConsentRecord, UserRole } from '@roomrenter/contracts';
import { Badge, Button, Card, Chip } from '@roomrenter/ui';
import { useAuth } from '../../lib/auth-context';

const CONSENT_PURPOSES: Array<{
  key: ConsentPurpose;
  label: string;
  desc: string;
  mode: 'required' | 'optional' | 'on_demand';
  whenNeeded?: string;
}> = [
  {
    key: 'core_service',
    label: 'Core Account & Visits',
    desc: 'Essential sign-in, scheduled visits, and booking updates. Cannot be turned off while your account is active.',
    mode: 'required',
  },
  {
    key: 'marketing_comms',
    label: 'WhatsApp & Price-Drop Alerts',
    desc: 'Optional updates on new rooms and rent drops matching your Indore shortlist. Off by default.',
    mode: 'optional',
  },
  {
    key: 'kyc_verification',
    label: 'Identity Verification (KYC)',
    desc: 'DigiLocker / PAN checks — never enabled by default.',
    mode: 'on_demand',
    whenNeeded: 'Requested only when you finalize a booking',
  },
  {
    key: 'police_verification',
    label: 'Tenant Police Verification',
    desc: 'State-mandated verification packet — never enabled by default.',
    mode: 'on_demand',
    whenNeeded: 'Requested only after move-in',
  },
];

const CONSENT_LABELS: Record<string, string> = {
  core_service: 'Core Account & Visits',
  kyc_verification: 'Identity Verification (KYC)',
  police_verification: 'Tenant Police Verification',
  marketing_comms: 'WhatsApp & Price-Drop Alerts',
  partner_sharing: 'Partner Service Sharing',
};

const ROLE_LABELS: Record<UserRole, string> = {
  seeker: 'Seeker',
  landlord: 'Landlord',
  partner_broker: 'Partner',
  captain: 'Visit Captain',
  admin: 'Admin',
  trust_safety: 'Trust & Safety',
};

export default function AccountPage() {
  const router = useRouter();
  const { user, ready, switchRole, logout, apiFetch } = useAuth();

  const [consents, setConsents] = useState<ConsentRecord[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadConsents = useCallback(async () => {
    try {
      const res = await apiFetch('/api/v1/consents');
      if (res.ok) {
        setConsents((await res.json()) as ConsentRecord[]);
      } else {
        setStatusMsg('Could not load your privacy preferences right now.');
      }
    } catch {
      setStatusMsg('Network error loading privacy preferences.');
    }
  }, [apiFetch]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    void loadConsents();
  }, [loadConsents, ready, router, user]);

  async function handleExportData() {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch('/api/v1/auth/export');
      if (!res.ok) {
        setStatusMsg('Could not export your data right now.');
        return;
      }
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `roomlelo-data-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg('Downloaded your DPDP data export.');
    } catch {
      setStatusMsg('Network error exporting your data.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAccount() {
    if (
      !window.confirm(
        'Permanently anonymize your KamraLelo account? Your phone, email, and name will be erased and you will be signed out. Financial/audit records required by law remain anonymized.',
      )
    ) {
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch('/api/v1/auth/account', { method: 'DELETE' });
      if (!res.ok) {
        setStatusMsg('Could not delete your account right now.');
        return;
      }
      await logout();
      router.push('/');
    } catch {
      setStatusMsg('Network error deleting your account.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRoleSwitch(role: UserRole, enableIfMissing = false) {
    setBusy(true);
    setStatusMsg(null);
    try {
      await switchRole(role, enableIfMissing);
      setStatusMsg(`Switched view to ${ROLE_LABELS[role] ?? role}.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not switch role right now.');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleConsent(purpose: ConsentPurpose, granted: boolean) {
    if (purpose === 'core_service') return;
    setBusy(true);
    try {
      const res = await apiFetch('/api/v1/consents', {
        method: 'POST',
        body: JSON.stringify({ purpose, policyVersion: 'v1.0', granted }),
      });
      if (res.ok) {
        await loadConsents();
        const label = CONSENT_LABELS[purpose] ?? purpose;
        setStatusMsg(`${label} updated to ${granted ? 'Allowed' : 'Turned Off'}.`);
      } else {
        const b = (await res.json().catch(() => ({}))) as { message?: string };
        setStatusMsg(b.message ?? 'Could not update privacy preference right now.');
      }
    } catch {
      setStatusMsg('Network error updating privacy preference.');
    } finally {
      setBusy(false);
    }
  }

  if (!ready || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f7fb] text-sm text-slate-600">
        Loading your account...
      </div>
    );
  }

  const latestConsentState = new Map<ConsentPurpose, boolean>();
  for (const c of consents) {
    if (!latestConsentState.has(c.purpose)) {
      latestConsentState.set(c.purpose, c.granted);
    }
  }

  const activeIsLandlord = user.activeRole === 'landlord' || user.activeRole === 'partner_broker';
  const activeIsCaptain = user.activeRole === 'captain';
  const activeIsAdmin = user.activeRole === 'admin' || user.activeRole === 'trust_safety';

  const quickLinks = [
    { href: '/explore', label: 'Explore Indore Map', desc: 'Browse rooms & flats', icon: Compass },
    { href: '/saved', label: 'Saved Homes & Alerts', desc: 'Your shortlist & price alerts', icon: Heart },
    { href: '/visits', label: 'Scheduled Visits', desc: 'Track tours & entry OTP', icon: Calendar },
    { href: '/inbox', label: 'Safe Chat Inbox', desc: 'Masked messages & calls', icon: MessageSquare },
    { href: '/vault', label: 'Escrow & Agreements', desc: 'Tokens, e-Sign & invoices', icon: Lock },
    ...(activeIsLandlord ? [{ href: '/landlord', label: 'Landlord Portal', desc: 'Manage listings & pings', icon: Building2 }] : []),
    ...(activeIsCaptain ? [{ href: '/captain', label: 'Visit Captain Console', desc: 'Duty toggle & check-ins', icon: UserCheck }] : []),
    ...(activeIsAdmin ? [{ href: '/admin', label: 'Admin & Trust Console', desc: 'Moderation & live funnel', icon: ShieldCheck }] : []),
  ];

  const signInBadgeLabel =
    user.email && user.phoneE164
      ? 'Email & Phone Verified'
      : user.email
        ? 'Email Verified'
        : user.phoneE164
          ? 'Phone Verified'
          : 'Signed In';

  return (
    <div className="min-h-screen bg-[#f6f7fb]">
      <header className="sticky top-0 z-20 border-b border-slate-900/[0.06] bg-[#f6f7fb]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 transition hover:text-slate-950"
            >
              <ArrowLeft className="h-4 w-4" />
              Home
            </Link>
            <span className="text-slate-400">|</span>
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#312e81] text-white shadow-sm">
                <Home className="h-4 w-4" />
              </div>
              <span className="font-display text-sm font-extrabold tracking-[-0.02em] text-slate-950">
                My Account
              </span>
            </div>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void logout().then(() => router.push('/'))}
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        {statusMsg && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-[#312e81]/25 bg-[#eef2ff] px-4 py-3 text-xs font-semibold text-[#1e1b4b]"
          >
            {statusMsg}
          </div>
        )}

        {/* Profile + Quick Portals */}
        <div className="grid gap-6 md:grid-cols-2">
          <Card className="space-y-5 p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h1 className="font-display text-2xl font-extrabold tracking-[-0.025em] text-slate-950">
                  {user.fullName}
                </h1>
                {user.email && (
                  <p className="break-all text-sm text-slate-700">{user.email}</p>
                )}
                <p className="text-xs text-slate-600 tabular-nums">
                  {user.phoneE164 ? `Phone: ${user.phoneE164}` : 'No phone number added'}
                </p>
              </div>
              <Badge tone="verified">
                <ShieldCheck className="h-3 w-3" />
                {signInBadgeLabel}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">
                <UserCheck className="h-3.5 w-3.5 text-[#1e1b4b]" />
                Mode: {ROLE_LABELS[user.activeRole] ?? user.activeRole}
              </Badge>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-600">
              {signInBadgeLabel} confirms your login contact only. Full ID / KYC verification and
              trust ratings appear only after completed checks.
            </p>

            <div className="border-t border-slate-100 pt-4">
              <div className="mb-2.5 text-xs font-bold text-slate-700">
                Switch Account Mode
              </div>
              <div className="flex flex-wrap gap-2">
                {user.roles.map((r) => (
                  <Chip
                    key={r}
                    active={user.activeRole === r}
                    disabled={busy}
                    onClick={() => void handleRoleSwitch(r)}
                  >
                    {ROLE_LABELS[r] ?? r}
                  </Chip>
                ))}
                {!user.roles.includes('landlord') && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void handleRoleSwitch('landlord', true)}
                  >
                    + Become a Landlord
                  </Button>
                )}
              </div>
              <p className="mt-2.5 text-[11px] leading-relaxed text-slate-600">
                Use one account to find homes as a Seeker or list your own property as a Landlord.
              </p>
            </div>
          </Card>

          {/* Useful Consumer Quick Actions */}
          <Card className="space-y-4 p-6">
            <div>
              <h2 className="font-display text-base font-bold tracking-[-0.015em] text-slate-950">
                Your KamraLelo Shortcuts
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-600">
                Showing shortcuts for <strong>{ROLE_LABELS[user.activeRole] ?? user.activeRole}</strong> mode.
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {quickLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group flex items-start justify-between gap-2 rounded-xl border border-slate-200/80 bg-[#f7f8fc] p-3 transition hover:border-[#312e81]/40 hover:bg-white"
                  >
                    <div className="flex items-start gap-2.5">
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#1e1b4b]" />
                      <div>
                        <div className="text-xs font-bold text-slate-900 group-hover:text-[#1e1b4b]">
                          {item.label}
                        </div>
                        <div className="text-[11px] text-slate-600">{item.desc}</div>
                      </div>
                    </div>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-500 group-hover:text-[#1e1b4b]" />
                  </Link>
                );
              })}
            </div>
          </Card>
        </div>

        {/* Clean Privacy & Preferences (DPDP Act 2023) */}
        <Card className="space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#1e1b4b]" />
                <h2 className="font-display text-base font-bold tracking-[-0.015em] text-slate-950">
                  Privacy &amp; Data Preferences
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                Manage how KamraLelo uses your data under India&apos;s DPDP Act 2023.
              </p>
            </div>
            <Link href="/privacy" className="text-xs font-semibold text-[#1e1b4b] hover:underline">
              Read Privacy Notice →
            </Link>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {CONSENT_PURPOSES.map((p) => {
              const isGranted = latestConsentState.get(p.key) ?? false;
              const isRequired = p.mode === 'required';
              const isOnDemand = p.mode === 'on_demand';
              return (
                <div
                  key={p.key}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/80 bg-[#f7f8fc] p-4"
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      {isRequired || isGranted ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#1e1b4b]" />
                      ) : (
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-slate-600" />
                      )}
                      {p.label}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{p.desc}</p>
                    {isOnDemand && !isGranted && p.whenNeeded && (
                      <p className="mt-1 text-[11px] font-semibold text-[#1e1b4b]">
                        {p.whenNeeded}
                      </p>
                    )}
                  </div>
                  {isRequired ? (
                    <Badge tone="verified" className="shrink-0">
                      Required
                    </Badge>
                  ) : isOnDemand && !isGranted ? (
                    <Badge tone="neutral" className="shrink-0">
                      Off until needed
                    </Badge>
                  ) : (
                    <Button
                      size="sm"
                      variant={isGranted ? 'secondary' : 'primary'}
                      disabled={busy}
                      className="shrink-0"
                      onClick={() => void handleToggleConsent(p.key, !isGranted)}
                    >
                      {isGranted ? 'Turn Off' : 'Allow'}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>

          {(() => {
            // Collapse consecutive duplicate consent rows (e.g. from past logins) so users see real changes
            const seenKeys = new Set<string>();
            const cleanHistory: ConsentRecord[] = [];
            for (const c of consents) {
              const key = `${c.purpose}:${c.granted}`;
              if (cleanHistory.length === 0 || !seenKeys.has(key)) {
                seenKeys.add(key);
                cleanHistory.push(c);
              }
            }
            if (cleanHistory.length === 0) return null;
            return (
              <div className="border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowHistory((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-950"
                >
                  {showHistory ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  {showHistory ? 'Hide' : 'View'} Privacy Activity Log ({cleanHistory.length})
                </button>

                {showHistory && (
                  <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200/80 bg-white">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                          <th className="px-4 py-2.5 font-semibold">Preference</th>
                          <th className="px-4 py-2.5 font-semibold">Status</th>
                          <th className="px-4 py-2.5 font-semibold">Updated</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cleanHistory.slice(0, 12).map((c) => (
                          <tr key={c.id} className="border-b border-slate-100 last:border-0 text-slate-700">
                            <td className="px-4 py-2.5 font-medium text-slate-900">
                              {CONSENT_LABELS[c.purpose] ?? c.purpose}
                            </td>
                            <td className="px-4 py-2.5">
                              <Badge tone={c.granted ? 'verified' : 'danger'}>
                                {c.granted ? 'Allowed' : 'Turned Off'}
                              </Badge>
                            </td>
                            <td className="px-4 py-2.5 text-slate-500 tabular-nums">
                              {new Date(c.createdAt).toLocaleString('en-IN')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })()}

          <div className="mt-6 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-900">Your Data &amp; Privacy Rights</p>
              <p className="text-xs text-slate-500">
                Download a copy of your profile &amp; privacy settings, or permanently delete your account.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => void handleExportData()}>
                Download My Data
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                disabled={busy}
                onClick={() => void handleDeleteAccount()}
              >
                Delete Account
              </Button>
            </div>
          </div>
        </Card>
      </main>
    </div>
  );
}
