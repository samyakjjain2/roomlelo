'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  MapPin,
  Upload,
  Zap,
} from 'lucide-react';
import type {
  BathroomType,
  BhkType,
  Furnishing,
  KitchenType,
  MediaAsset,
  PresignMediaResponse,
  PropertyType,
  TenantPref,
} from '@roomrenter/contracts';
import { formatInrFromPaise, INDORE_LOCALITIES } from '@roomrenter/geo-utils';
import { Badge, Button, Card, Chip } from '@roomrenter/ui';
import { useAuth } from '../../../lib/auth-context';

const LOCALITY_PRESETS = INDORE_LOCALITIES;

const APPLIANCE_OPTIONS = ['ac', 'fridge', 'washing_machine', 'geyser', 'ro', 'wifi', 'bed', 'wardrobe'];
const TENANT_OPTIONS: Array<{ key: TenantPref; label: string }> = [
  { key: 'any', label: 'Anyone' },
  { key: 'family', label: 'Family' },
  { key: 'working_professional', label: 'Working Pro' },
  { key: 'bachelor_any', label: 'Bachelors' },
  { key: 'bachelor_female', label: 'Female Only' },
  { key: 'couple_friendly', label: 'Couple Friendly' },
  { key: 'student', label: 'Student' },
];

const STEPS = ['Location', 'Specs', 'True Cost', 'Photos', 'Review'] as const;

export default function NewListingWizardPage() {
  const router = useRouter();
  const { user, ready, switchRole, apiFetch } = useAuth();

  const canPublishAsLandlord = Boolean(
    user?.roles.includes('landlord') ||
      user?.roles.includes('partner_broker') ||
      user?.roles.includes('admin'),
  );

  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1: Location & Building
  const [propertyName, setPropertyName] = useState('');
  const [propertyType, setPropertyType] = useState<PropertyType>('apartment_society');
  const [addressLine1, setAddressLine1] = useState('');
  const [locality, setLocality] = useState(LOCALITY_PRESETS[0]!.name);
  const [pincode, setPincode] = useState(LOCALITY_PRESETS[0]!.pincode);
  const [lat, setLat] = useState(LOCALITY_PRESETS[0]!.lat);
  const [lng, setLng] = useState(LOCALITY_PRESETS[0]!.lng);
  const [hasLift, setHasLift] = useState(true);
  const [isGated, setIsGated] = useState(true);

  // Step 2: Room / Flat Specs
  const [bhkType, setBhkType] = useState<BhkType>('1bhk');
  const [furnishing, setFurnishing] = useState<Furnishing>('semi_furnished');
  const [floorNumber, setFloorNumber] = useState(2);
  const [carpetAreaSqft, setCarpetAreaSqft] = useState(600);
  const [bathroomType, setBathroomType] = useState<BathroomType>('attached');
  const [kitchenType, setKitchenType] = useState<KitchenType>('shared');
  const [appliances, setAppliances] = useState<Record<string, boolean>>({ geyser: true, ro: true });
  const [tenantPref, setTenantPref] = useState<TenantPref[]>(['any']);
  const [petsAllowed, setPetsAllowed] = useState(false);
  const [parking2w, setParking2w] = useState(1);
  const [parking4w, setParking4w] = useState(0);

  // Step 3: True Monthly Cost
  const [title, setTitle] = useState('');
  const [rentRupees, setRentRupees] = useState(18000);
  const [depositRupees, setDepositRupees] = useState(40000);
  const [maintRupees, setMaintRupees] = useState(1200);
  const [electricityBasis, setElectricityBasis] = useState<'govt_meter' | 'submeter_rate' | 'fixed_monthly' | 'included_in_rent'>('govt_meter');
  const [lockInMonths, setLockInMonths] = useState(3);
  const [noticeDays, setNoticeDays] = useState(30);
  const [instantVisitReady, setInstantVisitReady] = useState(true);

  // Step 4: Media
  const [media, setMedia] = useState<MediaAsset[]>([]);

  useEffect(() => {
    if (ready && !user) router.replace('/login');
  }, [ready, router, user]);

  const totalMonthlyPaise = (rentRupees + maintRupees) * 100;

  async function handleFileSelect(files: FileList | null, source: 'live_camera' | 'gallery_upload') {
    if (!files || files.length === 0) return;
    setError(null);
    setUploading(true);
    try {
      let nextSortOrder = media.length;
      for (const file of Array.from(files)) {
        if (file.size > 25 * 1024 * 1024) {
          throw new Error(`"${file.name}" exceeds the 25 MB upload limit.`);
        }
        const mimeType = file.type || 'image/jpeg';
        const presignRes = await apiFetch('/api/v1/media/presign', {
          method: 'POST',
          body: JSON.stringify({
            filename: file.name,
            mimeType,
            sizeBytes: file.size,
            kind: mimeType.startsWith('video/') ? 'video_walkthrough' : 'photo',
            captureSource: source,
          }),
        });
        if (!presignRes.ok) {
          const b = (await presignRes.json()) as { message?: string };
          throw new Error(b.message ?? 'Presign failed');
        }
        const slot = (await presignRes.json()) as PresignMediaResponse;

        const putRes = await fetch(slot.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': mimeType },
          body: file,
        });
        if (!putRes.ok) throw new Error('Binary upload failed');

        const compRes = await apiFetch(`/api/v1/media/${slot.assetId}/complete`, {
          method: 'POST',
          body: JSON.stringify({ sortOrder: nextSortOrder++ }),
        });
        if (!compRes.ok) {
          const b = (await compRes.json().catch(() => ({}))) as { message?: string };
          throw new Error(b.message ?? 'Media completion failed');
        }
        const asset = (await compRes.json()) as MediaAsset;
        setMedia((prev) => [...prev, asset]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function handlePublish(submitImmediately: boolean) {
    setError(null);
    setBusy(true);
    try {
      // Automatically activate Landlord mode for Seeker-only accounts (one account does both)
      if (!canPublishAsLandlord) {
        await switchRole('landlord', true);
      }

      const effectiveTitle =
        title.trim().length >= 6
          ? title.trim()
          : `${furnishing.replace('_', ' ')} ${bhkType.replace('_', ' ')} in ${locality}`;

      const res = await apiFetch('/api/v1/listings/wizard', {
        method: 'POST',
        body: JSON.stringify({
          propertyName: propertyName.trim() || `${locality} Residency`,
          propertyType,
          addressLine1: addressLine1.trim() || `Main Road, ${locality}`,
          locality,
          city: 'Indore',
          state: 'Madhya Pradesh',
          pincode,
          lat,
          lng,
          hasLift,
          isGated,
          bhkType,
          furnishing,
          floorNumber,
          carpetAreaSqft: carpetAreaSqft > 0 ? carpetAreaSqft : undefined,
          parking2w,
          parking4w,
          appliances,
          bathroomType,
          kitchenType,
          title: effectiveTitle,
          tenantPref,
          petsAllowed,
          rentMonthlyPaise: Math.max(1000, rentRupees) * 100,
          depositPaise: Math.max(0, depositRupees) * 100,
          maintenancePaise: Math.max(0, maintRupees) * 100,
          electricityBasis,
          lockInMonths,
          noticeDays,
          instantVisitReady,
          mediaAssetIds: media.map((m) => m.id),
          submitImmediately,
        }),
      });
      if (!res.ok) {
        const b = (await res.json()) as { message?: string };
        throw new Error(b.message ?? 'Could not create listing');
      }
      router.push('/landlord');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publish failed');
    } finally {
      setBusy(false);
    }
  }

  if (!ready || !user) return null;

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5">
          <Link
            href="/landlord"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Landlord Portal</span>
            <span className="sm:hidden">Back</span>
          </Link>
          <span className="truncate font-display text-sm font-bold text-slate-900">
            <span className="hidden sm:inline">60-Sec Room / Flat Wizard</span>
            <span className="sm:hidden">List Property</span>
          </span>
          <Badge tone="live" className="shrink-0 whitespace-nowrap">
            Step {step + 1}/{STEPS.length}
          </Badge>
        </div>
        <div className="mx-auto flex max-w-4xl gap-1 px-4 pb-3">
          {STEPS.map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setStep(idx)}
              className="flex-1 text-left"
            >
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  idx <= step ? 'bg-indigo-700' : 'bg-slate-200'
                }`}
              />
              <span
                className={`mt-1 block text-[10px] font-medium ${
                  idx === step ? 'text-indigo-800' : 'text-slate-400'
                }`}
              >
                {label}
              </span>
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pt-6">
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="space-y-5 p-6 lg:col-span-2">
            {/* Step 1 */}
            {step === 0 && (
              <>
                <h1 className="font-display text-lg font-bold text-slate-900">
                  Where is the property?
                </h1>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Quick-pick Indore locality
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {LOCALITY_PRESETS.map((p) => (
                      <Chip
                        key={p.name}
                        active={locality === p.name}
                        onClick={() => {
                          setLocality(p.name);
                          setPincode(p.pincode);
                          setLat(p.lat);
                          setLng(p.lng);
                        }}
                      >
                        {p.name}
                      </Chip>
                    ))}
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Building / Society Name
                    </label>
                    <input
                      value={propertyName}
                      onChange={(e) => setPropertyName(e.target.value)}
                      placeholder="e.g. Emerald Palms"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-700"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Property Type
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { key: 'apartment_society', label: 'Apartment Society' },
                          { key: 'standalone_building', label: 'Standalone Building' },
                          { key: 'independent_house', label: 'Independent House' },
                          { key: 'builder_floor', label: 'Builder Floor' },
                          { key: 'villa', label: 'Villa' },
                        ] as const
                      ).map((opt) => (
                        <Chip
                          key={opt.key}
                          active={propertyType === opt.key}
                          onClick={() => setPropertyType(opt.key)}
                        >
                          {opt.label}
                        </Chip>
                      ))}
                    </div>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Street Address / Landmark
                  </label>
                  <input
                    value={addressLine1}
                    onChange={(e) => setAddressLine1(e.target.value)}
                    placeholder="e.g. 42, Scheme 54, near C21 Mall"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-700"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5">
                    <input type="checkbox" checked={hasLift} onChange={(e) => setHasLift(e.target.checked)} className="accent-indigo-700" />
                    Lift Available
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5">
                    <input type="checkbox" checked={isGated} onChange={(e) => setIsGated(e.target.checked)} className="accent-indigo-700" />
                    Gated Security
                  </label>
                </div>
              </>
            )}

            {/* Step 2 */}
            {step === 1 && (
              <>
                <h1 className="font-display text-lg font-bold text-slate-900">
                  Room or Flat specifications
                </h1>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Listing Type
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {(['private_room', '1rk', '1bhk', '2bhk', '3bhk', '4bhk_plus'] as const).map((t) => (
                      <Chip
                        key={t}
                        active={bhkType === t}
                        onClick={() => {
                          setBhkType(t);
                          const isDefaultPricing =
                            (rentRupees === 18000 && depositRupees === 40000) ||
                            (rentRupees === 6500 && depositRupees === 13000) ||
                            (rentRupees === 8500 && depositRupees === 17000);
                          if (isDefaultPricing) {
                            if (t === 'private_room') {
                              setRentRupees(6500);
                              setDepositRupees(13000);
                              setMaintRupees(500);
                            } else if (t === '1rk') {
                              setRentRupees(8500);
                              setDepositRupees(17000);
                              setMaintRupees(800);
                            } else {
                              setRentRupees(18000);
                              setDepositRupees(40000);
                              setMaintRupees(1200);
                            }
                          }
                        }}
                      >
                        {t === 'private_room' ? 'Private Room' : t.toUpperCase()}
                      </Chip>
                    ))}
                  </div>
                </div>

                {bhkType === 'private_room' && (
                  <div className="grid gap-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-indigo-950">
                        Bathroom Access
                      </label>
                      <select
                        value={bathroomType}
                        onChange={(e) => setBathroomType(e.target.value as BathroomType)}
                        className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm"
                      >
                        <option value="attached">Attached Bathroom</option>
                        <option value="common">Common Bathroom</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-indigo-950">
                        Kitchen Access
                      </label>
                      <select
                        value={kitchenType}
                        onChange={(e) => setKitchenType(e.target.value as KitchenType)}
                        className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm"
                      >
                        <option value="shared">Shared Kitchen</option>
                        <option value="independent">Independent Kitchen</option>
                        <option value="none">No Kitchen</option>
                      </select>
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Furnishing
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {(['unfurnished', 'semi_furnished', 'fully_furnished'] as const).map((f) => (
                      <Chip key={f} active={furnishing === f} onClick={() => setFurnishing(f)}>
                        {f.replace('_', ' ')}
                      </Chip>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Floor #</label>
                    <input type="number" value={floorNumber} onChange={(e) => setFloorNumber(Number(e.target.value))} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Area (sq.ft)</label>
                    <input
                      type="number"
                      min={1}
                      placeholder="Optional"
                      value={carpetAreaSqft || ''}
                      onChange={(e) => setCarpetAreaSqft(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)))}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Parking (2W / 4W)</label>
                    <div className="flex gap-1.5">
                      <input type="number" min={0} value={parking2w} onChange={(e) => setParking2w(Number(e.target.value))} className="w-1/2 rounded-xl border border-slate-300 px-2 py-2 text-sm tabular-nums" />
                      <input type="number" min={0} value={parking4w} onChange={(e) => setParking4w(Number(e.target.value))} className="w-1/2 rounded-xl border border-slate-300 px-2 py-2 text-sm tabular-nums" />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">Appliances Included</label>
                  <div className="flex flex-wrap gap-1.5">
                    {APPLIANCE_OPTIONS.map((a) => (
                      <Chip
                        key={a}
                        active={Boolean(appliances[a])}
                        onClick={() => setAppliances((prev) => ({ ...prev, [a]: !prev[a] }))}
                      >
                        {a.replace('_', ' ')}
                      </Chip>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">Preferred Tenants</label>
                  <div className="flex flex-wrap gap-1.5">
                    {TENANT_OPTIONS.map((opt) => {
                      const active = tenantPref.includes(opt.key);
                      return (
                        <Chip
                          key={opt.key}
                          active={active}
                          onClick={() =>
                            setTenantPref((prev) =>
                              active
                                ? prev.length > 1 ? prev.filter((x) => x !== opt.key) : prev
                                : [...prev, opt.key],
                            )
                          }
                        >
                          {opt.label}
                        </Chip>
                      );
                    })}
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={petsAllowed} onChange={(e) => setPetsAllowed(e.target.checked)} className="accent-indigo-700" />
                  Pets Allowed
                </label>
              </>
            )}

            {/* Step 3 */}
            {step === 2 && (
              <>
                <h1 className="font-display text-lg font-bold text-slate-900">
                  True Monthly Cost (zero hidden charges)
                </h1>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Listing Headline</label>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={`e.g. Sunlit ${bhkType.toUpperCase()} near ${locality}`}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-700"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Monthly Rent (₹)</label>
                    <input type="number" min={0} value={rentRupees || ''} onChange={(e) => setRentRupees(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)))} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Maintenance (₹)</label>
                    <input type="number" min={0} value={maintRupees || ''} onChange={(e) => setMaintRupees(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)))} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Deposit (₹)</label>
                    <input type="number" min={0} value={depositRupees || ''} onChange={(e) => setDepositRupees(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)))} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums" />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Electricity</label>
                    <select
                      value={electricityBasis}
                      onChange={(e) => setElectricityBasis(e.target.value as typeof electricityBasis)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="govt_meter">Govt Meter</option>
                      <option value="submeter_rate">Submeter Rate</option>
                      <option value="fixed_monthly">Fixed Monthly</option>
                      <option value="included_in_rent">Included in Rent</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Lock-in (months)</label>
                    <input type="number" min={0} value={lockInMonths} onChange={(e) => setLockInMonths(Number(e.target.value))} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Notice (days)</label>
                    <input type="number" min={0} value={noticeDays} onChange={(e) => setNoticeDays(Number(e.target.value))} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums" />
                  </div>
                </div>
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs">
                  <span className="flex items-center gap-2 font-semibold text-amber-900">
                    <Zap className="h-4 w-4 text-amber-600" />
                    Enable Instant Visit Ready (higher search rank!)
                  </span>
                  <input
                    type="checkbox"
                    checked={instantVisitReady}
                    onChange={(e) => setInstantVisitReady(e.target.checked)}
                    className="h-4 w-4 accent-amber-500"
                  />
                </label>
              </>
            )}

            {/* Step 4: Media Pipeline */}
            {step === 3 && (
              <>
                <h1 className="font-display text-lg font-bold text-slate-900">
                  Photos &amp; Live Walkthrough
                </h1>
                <p className="text-xs text-slate-500">
                  Upload clear room photos (automatically checked for duplicates).
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/50 p-6 text-center hover:bg-indigo-50">
                    <Camera className="mb-2 h-6 w-6 text-indigo-700" />
                    <span className="text-xs font-semibold text-indigo-950">
                      Capture Live Photo
                    </span>
                    <span className="mt-0.5 text-[11px] text-indigo-800">
                      Recommended for Verified badge
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => void handleFileSelect(e.target.files, 'live_camera')}
                    />
                  </label>
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center hover:bg-slate-100">
                    <Upload className="mb-2 h-6 w-6 text-slate-500" />
                    <span className="text-xs font-semibold text-slate-800">
                      Upload Photos / Video
                    </span>
                    <span className="mt-0.5 text-[11px] text-slate-500">
                      JPEG, PNG, WebP, MP4 (max 25 MB)
                    </span>
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                      className="hidden"
                      onChange={(e) => void handleFileSelect(e.target.files, 'gallery_upload')}
                    />
                  </label>
                </div>

                {uploading && (
                  <div className="text-xs font-medium text-indigo-800">
                    Uploading &amp; running duplicate hash check...
                  </div>
                )}

                {media.length > 0 && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    {media.map((m) => (
                      <div key={m.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                        {m.kind === 'photo' ? (
                          <img src={m.url} alt="" className="h-28 w-full object-cover" />
                        ) : (
                          <div className="flex h-28 items-center justify-center bg-slate-900 text-xs text-white">
                            Video uploaded
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2 p-2 text-[10px]">
                          {m.duplicateWarning ? (
                            <span className="flex items-center gap-1 font-semibold text-amber-700">
                              <AlertTriangle className="h-3 w-3" />
                              Duplicate photo flagged!
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              Unique · {m.captureSource}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => setMedia((prev) => prev.filter((x) => x.id !== m.id))}
                            className="font-semibold text-red-600 hover:underline"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* Step 5: Review */}
            {step === 4 && (
              <>
                <h1 className="font-display text-lg font-bold text-slate-900">
                  Review &amp; Publish
                </h1>
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
                  <div><strong>Property:</strong> {propertyName || `${locality} Residency`} ({propertyType})</div>
                  <div><strong>Locality:</strong> {locality}, Indore ({pincode})</div>
                  <div><strong>Type:</strong> {bhkType.toUpperCase()} · {furnishing.replace('_', ' ')} · {carpetAreaSqft} sq.ft</div>
                  <div><strong>Media Uploaded:</strong> {media.length} file(s)</div>
                  <div><strong>Instant Visit:</strong> {instantVisitReady ? 'Enabled' : 'Scheduled Only'}</div>
                </div>
                {!canPublishAsLandlord && (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-950">
                    Publishing will automatically activate <strong>Landlord mode</strong> on your
                    account — one KamraLelo account works as both Seeker and Landlord.
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="lg"
                    variant="primary"
                    disabled={busy}
                    onClick={() => void handlePublish(true)}
                  >
                    {busy ? 'Publishing...' : 'Submit for Verification'}
                  </Button>
                  <Button
                    size="lg"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void handlePublish(false)}
                  >
                    Save as Draft
                  </Button>
                </div>
              </>
            )}

            {/* Nav Buttons */}
            <div className="flex items-center gap-3 border-t border-slate-100 pt-4">
              {step > 0 && (
                <Button
                  variant="secondary"
                  className="px-5"
                  onClick={() => setStep((s) => Math.max(0, s - 1))}
                >
                  Back
                </Button>
              )}
              {step < STEPS.length - 1 && (
                <Button
                  variant="primary"
                  className="flex-1 sm:ml-auto sm:flex-none sm:px-6"
                  onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
                >
                  Next: {STEPS[step + 1]}
                </Button>
              )}
            </div>
          </Card>

          {/* Sticky Live True Monthly Cost Preview */}
          <div className="space-y-4">
            <Card className="sticky top-28 space-y-3 p-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Live Seeker Preview
              </div>
              <div>
                <Badge tone="live">{bhkType.replace('_', ' ').toUpperCase()}</Badge>
                <h3 className="mt-1.5 font-display text-sm font-bold text-slate-900">
                  {title.trim() || `Fresh ${bhkType.replace('_', ' ')} in ${locality}`}
                </h3>
                <p className="text-xs text-slate-500">{locality}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 text-xs tabular-nums">
                <div className="flex justify-between py-0.5 text-slate-600">
                  <span>Rent</span>
                  <span>{formatInrFromPaise(rentRupees * 100)}</span>
                </div>
                <div className="flex justify-between py-0.5 text-slate-600">
                  <span>Maintenance</span>
                  <span>{formatInrFromPaise(maintRupees * 100)}</span>
                </div>
                <div className="mt-1 flex justify-between border-t border-slate-200 pt-1.5 font-bold text-slate-900">
                  <span>True Monthly</span>
                  <span>{formatInrFromPaise(totalMonthlyPaise)}</span>
                </div>
                <div className="mt-1 flex justify-between text-[11px] text-slate-500">
                  <span>Deposit</span>
                  <span>{formatInrFromPaise(depositRupees * 100)}</span>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
