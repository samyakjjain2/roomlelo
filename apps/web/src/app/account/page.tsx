'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  Home,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { ConsentPurpose, ConsentRecord, UserRole } from '@roomrenter/contracts';
import { Badge, Button, Card, Chip } from '@roomrenter/ui';
import { useAuth } from '../../lib/auth-context';

const CONSENT_PURPOSES: Array<{ key: ConsentPurpose; label: string; desc: string }> = [
  { key: 'core_service', label: 'Core Account & Visits', desc: 'Essential login, visits & transactional alerts' },
  { key: 'kyc_verification', label: 'KYC Verification', desc: 'DigiLocker / PAN identity checks when booking' },
  { key: 'police_verification', label: 'Police Verification', desc: 'State-mandated tenant verification packet post move-in' },
  { key: 'marketing_comms', label: 'Marketing & Alerts', desc: 'Price-drop & new room alerts on WhatsApp/SMS' },
];

export default function AccountPage() {
  const router = useRouter();
  const {
    user,
    storageMode,
    ready,
    switchRole,
    rotateRefreshToken,
    logout,
    apiFetch,
  } = useAuth();

  const [consents, setConsents] = useState<ConsentRecord[]>([]);
  const [rbacResults, setRbacResults] = useState<Record<string, { ok: boolean; status: number; text: string }>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadConsents = useCallback(async () => {
    const res = await apiFetch('/api/v1/consents');
    if (res.ok) {
      setConsents((await res.json()) as ConsentRecord[]);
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

  async function handleRoleSwitch(role: UserRole, enableIfMissing = false) {
    setBusy(true);
    setStatusMsg(null);
    try {
      await switchRole(role, enableIfMissing);
      setStatusMsg(`Switched active role to "${role}" and issued fresh JWT + refresh token.`);
      setRbacResults({});
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Role switch failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleConsent(purpose: ConsentPurpose, granted: boolean) {
    setBusy(true);
    try {
      const res = await apiFetch('/api/v1/consents', {
        method: 'POST',
        body: JSON.stringify({ purpose, policyVersion: 'v1.0', granted }),
      });
      if (res.ok) {
        await loadConsents();
        setStatusMsg(`Recorded DPDP consent: ${purpose} = ${granted ? 'GRANTED' : 'REVOKED'}`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function testRbacGate(gate: 'landlord' | 'captain' | 'admin') {
    const res = await apiFetch(`/api/v1/auth/rbac-check/${gate}`);
    const body = (await res.json()) as { message?: string; activeRole?: string };
    setRbacResults((prev) => ({
      ...prev,
      [gate]: {
        ok: res.ok,
        status: res.status,
        text: res.ok ? `200 Allowed (${body.activeRole})` : `${res.status} Denied — ${body.message ?? 'Forbidden'}`,
      },
    }));
  }

  async function handleRotate() {
    setBusy(true);
    setStatusMsg(null);
    try {
      await rotateRefreshToken();
      setStatusMsg('Refresh token rotated safely (old token revoked — replay protection active).');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Rotation failed');
    } finally {
      setBusy(false);
    }
  }

  if (!ready || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading account...
      </div>
    );
  }

  const latestConsentState = new Map<ConsentPurpose, boolean>();
  for (const c of consents) {
    if (!latestConsentState.has(c.purpose)) {
      latestConsentState.set(c.purpose, c.granted);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Home
            </Link>
            <span className="text-slate-300">|</span>
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-600 text-white">
                <Home className="h-4 w-4" />
              </div>
              <span className="font-display text-sm font-bold text-slate-900">
                Account &amp; RBAC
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
          <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-medium text-teal-900">
            {statusMsg}
          </div>
        )}

        {/* Profile + Role Switcher */}
        <div className="grid gap-6 md:grid-cols-2">
          <Card className="space-y-4 p-5">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="font-display text-xl font-bold text-slate-900">
                  {user.fullName}
                </h1>
                <p className="text-sm text-slate-500 tabular-nums">{user.phoneE164}</p>
              </div>
              <Badge tone={storageMode === 'postgres' ? 'verified' : 'live'}>
                {storageMode === 'postgres' ? 'PostgreSQL' : 'Memory Dev Mode'}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge tone="verified">
                <UserCheck className="h-3.5 w-3.5" />
                Active: {user.activeRole}
              </Badge>
              <Badge tone="neutral">Trust Score: {user.trustScore.toFixed(1)} / 5</Badge>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <div className="mb-2 text-xs font-semibold text-slate-700">
                Switch Role (Multi-role Account)
              </div>
              <div className="flex flex-wrap gap-2">
                {user.roles.map((r) => (
                  <Chip
                    key={r}
                    active={user.activeRole === r}
                    disabled={busy}
                    onClick={() => void handleRoleSwitch(r)}
                  >
                    {r}
                  </Chip>
                ))}
                {!user.roles.includes('landlord') && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void handleRoleSwitch('landlord', true)}
                  >
                    + Enable Landlord Role
                  </Button>
                )}
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Users can self-enable <code>seeker</code> / <code>landlord</code> only. Admin &amp;
                Captain roles require server-side verification.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleRotate()}>
                <RefreshCw className="h-3.5 w-3.5" />
                Rotate Refresh Token
              </Button>
            </div>
          </Card>

          {/* Live RBAC Gate Tester */}
          <Card className="space-y-4 p-5">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-teal-600" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                RBAC Protected Gate Tester
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Calls real guarded NestJS endpoints using your signed JWT. Try different demo personas
              to verify <code>200</code> vs <code>403</code> enforcement.
            </p>
            <div className="space-y-2.5">
              {(['landlord', 'captain', 'admin'] as const).map((gate) => {
                const result = rbacResults[gate];
                return (
                  <div
                    key={gate}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
                  >
                    <div>
                      <div className="text-xs font-semibold capitalize text-slate-800">
                        /auth/rbac-check/{gate}
                      </div>
                      <div
                        className={`text-[11px] ${
                          result
                            ? result.ok
                              ? 'text-emerald-700'
                              : 'text-red-600'
                            : 'text-slate-400'
                        }`}
                      >
                        {result ? result.text : 'Not tested yet'}
                      </div>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => void testRbacGate(gate)}>
                      Test
                    </Button>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>

        {/* DPDP Consent Ledger */}
        <Card className="space-y-4 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-teal-600" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                DPDP Privacy &amp; Consent Ledger
              </h2>
            </div>
            <Badge tone="neutral">{consents.length} audit events</Badge>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {CONSENT_PURPOSES.map((p) => {
              const isGranted = latestConsentState.get(p.key) ?? false;
              return (
                <div
                  key={p.key}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      {isGranted ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <ShieldAlert className="h-3.5 w-3.5 text-slate-400" />
                      )}
                      {p.label}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">{p.desc}</p>
                  </div>
                  <Button
                    size="sm"
                    variant={isGranted ? 'secondary' : 'primary'}
                    disabled={busy}
                    onClick={() => void handleToggleConsent(p.key, !isGranted)}
                  >
                    {isGranted ? 'Revoke' : 'Grant'}
                  </Button>
                </div>
              );
            })}
          </div>

          {consents.length > 0 && (
            <div className="overflow-x-auto border-t border-slate-100 pt-4">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Purpose</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Policy</th>
                    <th className="py-2 font-medium">Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {consents.slice(0, 8).map((c) => (
                    <tr key={c.id} className="border-b border-slate-100 text-slate-700">
                      <td className="py-2 pr-3 font-mono text-[11px]">{c.purpose}</td>
                      <td className="py-2 pr-3">
                        <Badge tone={c.granted ? 'verified' : 'danger'}>
                          {c.granted ? 'granted' : 'revoked'}
                        </Badge>
                      </td>
                      <td className="py-2 pr-3">{c.policyVersion}</td>
                      <td className="py-2 text-slate-500 tabular-nums">
                        {new Date(c.createdAt).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
