'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, ArrowLeft, FileSignature, Home, Printer } from 'lucide-react';
import { formatInrFromPaise } from '@roomrenter/geo-utils';
import { Badge, Button, Card } from '@roomrenter/ui';

function RentAgreementContent() {
  const sp = useSearchParams();
  const initialProperty = sp.get('property') ?? '';
  const initialRent = Number(sp.get('rent') ?? 12000);

  const [landlordName, setLandlordName] = useState('');
  const [tenantName, setTenantName] = useState('');
  const [propertyAddress, setPropertyAddress] = useState(
    initialProperty ? `${initialProperty}, Indore, Madhya Pradesh` : '',
  );
  const [monthlyRent, setMonthlyRent] = useState(
    Number.isFinite(initialRent) && initialRent >= 1000 ? Math.round(initialRent) : 12000,
  );
  const [depositRupees, setDepositRupees] = useState(
    Number.isFinite(initialRent) && initialRent >= 1000 ? Math.round(initialRent * 2) : 24000,
  );
  const [maintRupees, setMaintRupees] = useState(0);
  const [moveInDate, setMoveInDate] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [lockInMonths, setLockInMonths] = useState(3);
  const [noticeDays, setNoticeDays] = useState(30);
  const [electricityNote, setElectricityNote] = useState<'Sub-meter / Actuals' | 'Included in Rent'>(
    'Sub-meter / Actuals',
  );

  const safeRent = Number.isFinite(monthlyRent) && monthlyRent > 0 ? monthlyRent : 0;
  const safeDeposit = Number.isFinite(depositRupees) && depositRupees >= 0 ? depositRupees : 0;
  const safeMaint = Number.isFinite(maintRupees) && maintRupees >= 0 ? maintRupees : 0;

  const missingFields: string[] = [];
  if (landlordName.trim().length < 2) missingFields.push('Landlord Full Name');
  if (tenantName.trim().length < 2) missingFields.push('Tenant Full Name');
  if (propertyAddress.trim().length < 5) missingFields.push('Rented Property Address');
  if (safeRent < 1000) missingFields.push('Monthly Rent (min ₹1,000)');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(moveInDate)) missingFields.push('Move-In Date');
  const canPrint = missingFields.length === 0;

  const startFormatted = /^\d{4}-\d{2}-\d{2}$/.test(moveInDate)
    ? new Date(`${moveInDate}T00:00:00`).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : moveInDate;

  return (
    <div className="min-h-screen bg-[#f6f7fb] pb-16">
      <header className="border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Home
            </Link>
            <span className="text-slate-300">|</span>
            <span className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900">
              <Home className="h-4 w-4 text-indigo-700" />
              Free 11-Month Rent Agreement
            </span>
          </div>
          <Button
            variant="primary"
            size="sm"
            disabled={!canPrint}
            onClick={() => window.print()}
          >
            <Printer className="h-4 w-4" />
            Print / Save PDF
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 print:max-w-none print:p-0">
        <Card className="space-y-4 p-5 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-display text-xl font-extrabold text-slate-950">
                11-Month Rent Agreement Draft (Indore / MP)
              </h1>
              <p className="text-xs text-slate-600">
                100% free &amp; private — runs in your browser. Fill details below, print, and sign
                with your landlord/tenant (or paste onto ₹500 MP e-Stamp paper).
              </p>
            </div>
            <Badge tone="verified">₹0 Free Tool</Badge>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="ra-landlord" className="mb-1 block text-xs font-semibold text-slate-700">
                Landlord / Owner Full Name
              </label>
              <input
                id="ra-landlord"
                value={landlordName}
                onChange={(e) => setLandlordName(e.target.value)}
                placeholder="e.g. Rajesh Verma"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600"
              />
            </div>
            <div>
              <label htmlFor="ra-tenant" className="mb-1 block text-xs font-semibold text-slate-700">
                Tenant Full Name
              </label>
              <input
                id="ra-tenant"
                value={tenantName}
                onChange={(e) => setTenantName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600"
              />
            </div>
            <div>
              <label htmlFor="ra-movein" className="mb-1 block text-xs font-semibold text-slate-700">
                Move-In / Start Date
              </label>
              <input
                id="ra-movein"
                type="date"
                value={moveInDate}
                onChange={(e) => setMoveInDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="ra-address" className="mb-1 block text-xs font-semibold text-slate-700">
                Complete Rented Property Address
              </label>
              <input
                id="ra-address"
                value={propertyAddress}
                onChange={(e) => setPropertyAddress(e.target.value)}
                placeholder="e.g. Flat 302, Sudama Nagar Residency, Indore, MP"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600"
              />
            </div>
            <div>
              <label htmlFor="ra-rent" className="mb-1 block text-xs font-semibold text-slate-700">
                Monthly Rent (₹)
              </label>
              <input
                id="ra-rent"
                type="number"
                min={1000}
                value={monthlyRent || ''}
                onChange={(e) => setMonthlyRent(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600"
              />
            </div>
            <div>
              <label htmlFor="ra-deposit" className="mb-1 block text-xs font-semibold text-slate-700">
                Refundable Security Deposit (₹)
              </label>
              <input
                id="ra-deposit"
                type="number"
                min={0}
                placeholder="0"
                value={depositRupees || ''}
                onChange={(e) => setDepositRupees(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600"
              />
            </div>
            <div>
              <label htmlFor="ra-maint" className="mb-1 block text-xs font-semibold text-slate-700">
                Monthly Maintenance (₹)
              </label>
              <input
                id="ra-maint"
                type="number"
                min={0}
                placeholder="0"
                value={maintRupees || ''}
                onChange={(e) => setMaintRupees(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600"
              />
            </div>
            <div>
              <label htmlFor="ra-lockin" className="mb-1 block text-xs font-semibold text-slate-700">
                Lock-in Period (Months)
              </label>
              <input
                id="ra-lockin"
                type="number"
                min={0}
                max={11}
                placeholder="0"
                value={lockInMonths || ''}
                onChange={(e) =>
                  setLockInMonths(
                    e.target.value === '' ? 0 : Math.min(11, Math.max(0, Number(e.target.value))),
                  )
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600"
              />
            </div>
            <div>
              <label htmlFor="ra-notice" className="mb-1 block text-xs font-semibold text-slate-700">
                Notice Period (Days)
              </label>
              <input
                id="ra-notice"
                type="number"
                min={15}
                max={90}
                value={noticeDays || ''}
                onChange={(e) =>
                  setNoticeDays(
                    e.target.value === '' ? 0 : Math.min(90, Math.max(0, Number(e.target.value))),
                  )
                }
                onBlur={() => setNoticeDays((d) => Math.min(90, Math.max(15, d || 15)))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600"
              />
            </div>
            <div>
              <label htmlFor="ra-elec" className="mb-1 block text-xs font-semibold text-slate-700">
                Electricity Charges
              </label>
              <select
                id="ra-elec"
                value={electricityNote}
                onChange={(e) =>
                  setElectricityNote(e.target.value as 'Sub-meter / Actuals' | 'Included in Rent')
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="Sub-meter / Actuals">Sub-meter / Actuals</option>
                <option value="Included in Rent">Included in Rent</option>
              </select>
            </div>
          </div>

          {!canPrint && (
            <div className="flex items-start gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs text-indigo-950">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700" />
              <span>
                Complete <strong>{missingFields.join(', ')}</strong> above to unlock Print / Save PDF.
              </span>
            </div>
          )}
        </Card>

        {/* Printable 11-Month Agreement Sheet */}
        <Card className="space-y-4 bg-white p-6 text-xs leading-relaxed text-slate-800 sm:p-8 print:border-0 print:shadow-none">
          <div className="border-b border-slate-200 pb-4 text-center">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-800 print:text-slate-700">
              <FileSignature className="h-3.5 w-3.5" />
              Residential Leave &amp; License / Rent Agreement (11 Months)
            </div>
            <h2 className="mt-1 font-display text-lg font-extrabold text-slate-950">
              RENTAL AGREEMENT — INDORE, MADHYA PRADESH
            </h2>
          </div>

          <p>
            This Rental Agreement is made on <strong>{startFormatted}</strong> between{' '}
            <strong>{landlordName.trim() || '________________________'}</strong> (hereinafter called the{' '}
            <strong>&quot;Landlord / Licensor&quot;</strong>) and{' '}
            <strong>{tenantName.trim() || '________________________'}</strong> (hereinafter called the{' '}
            <strong>&quot;Tenant / Licensee&quot;</strong>) for the residential premises situated at:{' '}
            <strong>{propertyAddress.trim() || '________________________________________'}</strong>.
          </p>

          <ol className="list-decimal space-y-2 pl-5">
            <li>
              <strong>Term:</strong> The tenancy is for a fixed period of <strong>11 months</strong>{' '}
              commencing from <strong>{startFormatted}</strong>, purely for residential use.
            </li>
            <li>
              <strong>Monthly Rent &amp; Maintenance:</strong> The Tenant shall pay a monthly rent of{' '}
              <strong>{formatInrFromPaise(safeRent * 100)}</strong>
              {safeMaint > 0
                ? ` plus monthly maintenance of ${formatInrFromPaise(safeMaint * 100)}`
                : ''}{' '}
              on or before the 5th day of each calendar month via UPI / Bank Transfer.
            </li>
            <li>
              <strong>Electricity &amp; Utilities:</strong> Electricity charges are{' '}
              <strong>{electricityNote}</strong>. The Tenant shall pay utility bills on time based on
              actual reading.
            </li>
            <li>
              <strong>Refundable Security Deposit:</strong> The Tenant has paid an interest-free
              refundable security deposit of{' '}
              <strong>{formatInrFromPaise(safeDeposit * 100)}</strong>, which the Landlord shall refund
              in full upon peaceful handover of keys after deducting only unpaid bills or documented
              damages beyond normal wear and tear.
            </li>
            <li>
              <strong>Lock-in &amp; Notice Period:</strong> Initial lock-in period is{' '}
              <strong>{lockInMonths} month(s)</strong>. Either party may terminate thereafter by giving{' '}
              <strong>{noticeDays} days&apos;</strong> written notice.
            </li>
            <li>
              <strong>Handover &amp; Inspection:</strong> Both parties agree to record move-in condition
              photos and meter readings on handover day to prevent deposit disputes.
            </li>
          </ol>

          <div className="grid gap-6 border-t border-slate-200 pt-6 sm:grid-cols-2">
            <div className="space-y-6">
              <div className="font-bold text-slate-900">LANDLORD / OWNER SIGNATURE</div>
              <div className="border-b border-slate-400 pt-4" />
              <div className="text-[11px] text-slate-600">
                Name: {landlordName.trim() || '________________________'}
              </div>
            </div>
            <div className="space-y-6">
              <div className="font-bold text-slate-900">TENANT / LICENSEE SIGNATURE</div>
              <div className="border-b border-slate-400 pt-4" />
              <div className="text-[11px] text-slate-600">
                Name: {tenantName.trim() || '________________________'}
              </div>
            </div>
          </div>

          <p className="border-t border-slate-100 pt-3 text-[10px] text-slate-500">
            Note: This is a standard 11-month draft template provided free by KamraLelo. For legal
            enforceability, execute on applicable Madhya Pradesh e-Stamp paper with two witnesses.
          </p>
        </Card>
      </main>
    </div>
  );
}

export default function RentAgreementPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f6f7fb] p-8 text-center text-xs text-slate-500">
          Loading Rent Agreement Generator...
        </div>
      }
    >
      <RentAgreementContent />
    </Suspense>
  );
}
