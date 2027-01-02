'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, FileText, Home, Printer } from 'lucide-react';
import { formatInrFromPaise } from '@roomrenter/geo-utils';
import { Badge, Button, Card } from '@roomrenter/ui';

function monthList(startMonth: string, count: number): string[] {
  const match = /^(\d{4})-(\d{2})$/.exec(startMonth ?? '');
  const y = match ? Number(match[1]) : 2026;
  const m = match ? Number(match[2]) - 1 : 3;
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const dt = new Date(y, m + i, 1);
    out.push(
      dt.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
    );
  }
  return out;
}

export default function HraReceiptGeneratorPage() {
  const [tenantName, setTenantName] = useState('');
  const [monthlyRent, setMonthlyRent] = useState(12000);
  const [startMonth, setStartMonth] = useState('2026-04');
  const [monthsCount, setMonthsCount] = useState(3);
  const [propertyAddress, setPropertyAddress] = useState('');
  const [landlordName, setLandlordName] = useState('');
  const [landlordPan, setLandlordPan] = useState('');
  const [paymentMode, setPaymentMode] = useState<'UPI' | 'NEFT / Bank Transfer' | 'Cash'>('UPI');

  const safeRent = Number.isFinite(monthlyRent) && monthlyRent > 0 ? monthlyRent : 0;
  const safeMonths = Number.isFinite(monthsCount) ? Math.min(12, Math.max(0, Math.round(monthsCount))) : 0;
  const totalReceiptRent = safeRent * Math.min(12, Math.max(1, safeMonths || 1));
  const panRequired = totalReceiptRent > 100000;
  const validPan = /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(landlordPan.trim());
  const stampRequired = paymentMode === 'Cash' && safeRent > 5000;

  const validMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(startMonth.trim());
  const panProvided = landlordPan.trim().length > 0;

  const missingFields: string[] = [];
  if (tenantName.trim().length < 2) missingFields.push('Tenant Full Name');
  if (safeRent < 1000) missingFields.push('Monthly Rent (min ₹1,000)');
  if (!validMonth) missingFields.push('valid Start Month');
  if (safeMonths < 1) missingFields.push('# of Months (1–12)');
  if (propertyAddress.trim().length < 5) missingFields.push('Rented Property Address');
  if (landlordName.trim().length < 2) missingFields.push('Landlord Full Name');
  if (panRequired && !validPan) {
    missingFields.push('valid Landlord PAN (required > ₹1L/yr)');
  } else if (panProvided && !validPan) {
    missingFields.push('valid 10-character Landlord PAN');
  }
  const canPrint = missingFields.length === 0;

  const receipts = useMemo(
    () => monthList(startMonth, Math.min(12, Math.max(1, safeMonths || 1))),
    [safeMonths, startMonth],
  );

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <header className="border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
              <ArrowLeft className="h-4 w-4" />
              Home
            </Link>
            <span className="text-slate-300">|</span>
            <span className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900">
              <FileText className="h-4 w-4 text-indigo-700" />
              Free HRA Rent Receipt Generator
            </span>
          </div>
          <Button size="sm" variant="primary" disabled={!canPrint} onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print / Save PDF
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
          {/* Input Form (hidden when printing!) */}
          <Card className="h-fit space-y-4 p-5 print:hidden">
            <div>
              <Badge tone="verified">Income-tax Act, 2025 · Form 124</Badge>
              <h1 className="mt-2 font-display text-xl font-bold text-slate-900">
                HRA Rent Receipts
              </h1>
              <p className="mt-0.5 text-xs text-slate-600">
                For FY 2026–27 onwards, receipts fall under the <strong>Income-tax Act, 2025</strong>{' '}
                (effective 1 April 2026) and employer declarations use <strong>Form 124</strong> (replacing
                Form 12BB). Generated locally in your browser — nothing is uploaded.
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="hra-tenant-name" className="mb-1 block font-semibold text-slate-700">Tenant Full Name</label>
                <input id="hra-tenant-name" value={tenantName} onChange={(e) => setTenantName(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#312e81]" />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="hra-monthly-rent" className="mb-1 block font-semibold text-slate-700">Monthly Rent (₹)</label>
                  <input id="hra-monthly-rent" type="number" min={1000} value={monthlyRent || ''} onChange={(e) => setMonthlyRent(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)))} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums" />
                </div>
                <div>
                  <label htmlFor="hra-payment-mode" className="mb-1 block font-semibold text-slate-700">Payment Mode</label>
                  <select id="hra-payment-mode" value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as typeof paymentMode)} className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-sm">
                    <option>UPI</option>
                    <option>NEFT / Bank Transfer</option>
                    <option>Cash</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="hra-start-month" className="mb-1 block font-semibold text-slate-700">Start Month</label>
                  <input id="hra-start-month" type="month" value={startMonth} onChange={(e) => setStartMonth(e.target.value)} className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="hra-months-count" className="mb-1 block font-semibold text-slate-700"># of Months</label>
                  <input
                    id="hra-months-count"
                    type="number"
                    min={1}
                    max={12}
                    value={monthsCount || ''}
                    onChange={(e) => {
                      const v = e.target.value === '' ? 0 : Number(e.target.value);
                      setMonthsCount(Number.isFinite(v) ? Math.min(12, Math.max(0, Math.round(v))) : 0);
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="hra-property-address" className="mb-1 block font-semibold text-slate-700">Rented Property Address</label>
                <textarea id="hra-property-address" rows={2} value={propertyAddress} onChange={(e) => setPropertyAddress(e.target.value)} placeholder="House / Flat No., Locality, Indore, MP" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#312e81]" />
              </div>
              <div>
                <label htmlFor="hra-landlord-name" className="mb-1 block font-semibold text-slate-700">Landlord Full Name</label>
                <input id="hra-landlord-name" value={landlordName} onChange={(e) => setLandlordName(e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-[#312e81]" />
              </div>
              <div>
                <label htmlFor="hra-landlord-pan" className="mb-1 block font-semibold text-slate-700">
                  Landlord PAN {panRequired && <span className="text-red-700">(Required &gt; ₹1L/yr)</span>}
                </label>
                <input
                  id="hra-landlord-pan"
                  value={landlordPan}
                  onChange={(e) => setLandlordPan(e.target.value.toUpperCase().slice(0, 10))}
                  placeholder="ABCDE1234F"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-[#312e81]"
                />
              </div>
            </div>

            {panRequired && !validPan && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Total rent is <strong>{formatInrFromPaise(totalReceiptRent * 100)}</strong> (&gt; ₹1,00,000).
                  {landlordPan.trim()
                    ? ' Enter a valid 10-character Landlord PAN (e.g. ABCDE1234F).'
                    : ' Income Tax rules mandate adding Landlord PAN for HRA claim.'}
                </span>
              </div>
            )}
            {stampRequired && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-[11px] text-red-800">
                Affix a ₹1 revenue stamp on printed receipts paid in <strong>cash &gt; ₹5,000</strong>.
              </div>
            )}

            {!canPrint && (
              <div className="rounded-xl border border-slate-300 bg-slate-50 p-3 text-[11px] text-slate-700">
                <strong>Complete required fields to download/print:</strong>{' '}
                {missingFields.join(', ')}.
              </div>
            )}

            <Button size="lg" className="w-full" disabled={!canPrint} onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              {canPrint
                ? `Download / Print ${receipts.length} Receipt${receipts.length > 1 ? 's' : ''}`
                : 'Fill required fields to print'}
            </Button>
          </Card>

          {/* Printable Preview Cards */}
          <div className="space-y-4">
            {receipts.map((month, idx) => (
              <div
                key={month}
                className="break-inside-avoid rounded-2xl border border-slate-300 bg-white p-6 shadow-sm print:rounded-none print:border-slate-400 print:shadow-none"
              >
                <div className="flex items-start justify-between border-b border-slate-200 pb-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-800">
                      <Home className="h-3.5 w-3.5" />
                      Rent Receipt #{idx + 1}
                    </div>
                    <h2 className="mt-0.5 font-display text-lg font-bold text-slate-900">
                      {month}
                    </h2>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="text-[11px] text-slate-500">Amount Received</div>
                    <div className="font-display text-xl font-bold text-slate-900">
                      {formatInrFromPaise(safeRent * 100)}
                    </div>
                  </div>
                </div>

                <p className="mt-4 text-sm leading-relaxed text-slate-700">
                  Received sum of <strong>{formatInrFromPaise(safeRent * 100)}</strong> via{' '}
                  <strong>{paymentMode}</strong> from <strong>{tenantName || '________________'}</strong>{' '}
                  towards house rent for the month of <strong>{month}</strong> for the property situated at:{' '}
                  <strong>{propertyAddress || '________________'}</strong>.
                </p>

                <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-t border-dashed border-slate-200 pt-4 text-xs text-slate-600">
                  <div className="space-y-1">
                    <div>
                      <strong>Landlord Name:</strong> {landlordName || '________________'}
                    </div>
                    <div>
                      <strong>Landlord PAN:</strong>{' '}
                      <span className="font-mono">{landlordPan || 'Not provided'}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="mb-6 border-b border-slate-400 px-10" />
                    <div className="font-semibold text-slate-800">
                      Landlord Signature{stampRequired ? ' (across ₹1 Revenue Stamp)' : ''}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
