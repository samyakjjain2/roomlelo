import { z } from 'zod';

// --- Core Enums (mirror docs/schema_v1.sql) ---
export const UserRoleSchema = z.enum([
  'seeker',
  'landlord',
  'partner_broker',
  'captain',
  'admin',
  'trust_safety',
]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const ConsentPurposeSchema = z.enum([
  'core_service',
  'kyc_verification',
  'police_verification',
  'marketing_comms',
  'partner_sharing',
]);
export type ConsentPurpose = z.infer<typeof ConsentPurposeSchema>;

export const BhkTypeSchema = z.enum([
  'private_room',
  '1rk',
  '1bhk',
  '2bhk',
  '3bhk',
  '4bhk_plus',
]);
export type BhkType = z.infer<typeof BhkTypeSchema>;

export const FurnishingSchema = z.enum([
  'unfurnished',
  'semi_furnished',
  'fully_furnished',
]);
export type Furnishing = z.infer<typeof FurnishingSchema>;

export const TenantPrefSchema = z.enum([
  'any',
  'family',
  'bachelor_male',
  'bachelor_female',
  'bachelor_any',
  'working_professional',
  'student',
  'couple_friendly',
]);
export type TenantPref = z.infer<typeof TenantPrefSchema>;

export const ElectricityBasisSchema = z.enum([
  'govt_meter',
  'submeter_rate',
  'fixed_monthly',
  'included_in_rent',
]);

export const VerificationTierSchema = z.enum([
  'unverified',
  'doc_verified',
  'field_verified',
  'gold_verified',
]);

export const ListingStatusSchema = z.enum([
  'draft',
  'pending_verification',
  'active_verified',
  'stale_warning',
  'auto_paused',
  'reserved',
  'occupied',
  'rejected',
  'delisted',
]);

export const VisitModeSchema = z.enum([
  'instant_captain',
  'scheduled_captain',
  'scheduled_owner',
]);
export type VisitMode = z.infer<typeof VisitModeSchema>;

// --- Inventory & Media Contracts (Stage 2) ---
export const PropertyTypeSchema = z.enum([
  'apartment_society',
  'standalone_building',
  'independent_house',
  'builder_floor',
  'villa',
]);
export type PropertyType = z.infer<typeof PropertyTypeSchema>;

export const BathroomTypeSchema = z.enum(['attached', 'common', 'mixed']);
export type BathroomType = z.infer<typeof BathroomTypeSchema>;

export const KitchenTypeSchema = z.enum(['independent', 'shared', 'none']);
export type KitchenType = z.infer<typeof KitchenTypeSchema>;

export const MediaKindSchema = z.enum(['photo', 'video_walkthrough', 'floorplan']);
export type MediaKind = z.infer<typeof MediaKindSchema>;

export const CaptureSourceSchema = z.enum([
  'live_camera',
  'gallery_upload',
  'captain_capture',
]);
export type CaptureSource = z.infer<typeof CaptureSourceSchema>;

export const MediaAssetSchema = z.object({
  id: z.string(),
  listingId: z.string().nullable(),
  kind: MediaKindSchema,
  mimeType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  url: z.string(),
  roomTag: z.string().nullable(),
  captureSource: CaptureSourceSchema,
  sha256: z.string(),
  duplicateWarning: z.boolean().default(false),
  duplicateOfId: z.string().nullable().optional(),
  moderationStatus: z.enum(['pending', 'approved', 'rejected']),
  sortOrder: z.number().int().nonnegative(),
  createdAt: z.string(),
});
export type MediaAsset = z.infer<typeof MediaAssetSchema>;

export const PresignMediaRequestSchema = z.object({
  filename: z.string().min(1).max(180),
  mimeType: z.string().regex(/^(image\/(jpeg|png|webp)|video\/(mp4|webm))$/, 'Allowed: JPEG, PNG, WebP, MP4, WebM'),
  sizeBytes: z.number().int().positive().max(25 * 1024 * 1024, 'Max file size 25 MB'),
  kind: MediaKindSchema.default('photo'),
  roomTag: z.string().max(40).optional(),
  captureSource: CaptureSourceSchema.default('live_camera'),
});
export type PresignMediaRequest = z.infer<typeof PresignMediaRequestSchema>;

export const PresignMediaResponseSchema = z.object({
  assetId: z.string(),
  uploadUrl: z.string(),
  uploadMethod: z.enum(['PUT']),
  storageDriver: z.enum(['local_disk', 'r2_s3']),
  expiresInSec: z.number().int().positive(),
  fileUrl: z.string(),
});
export type PresignMediaResponse = z.infer<typeof PresignMediaResponseSchema>;

export const CompleteMediaRequestSchema = z.object({
  listingId: z.string().optional(),
  roomTag: z.string().max(40).optional(),
  sortOrder: z.number().int().nonnegative().default(0),
});
export type CompleteMediaRequest = z.infer<typeof CompleteMediaRequestSchema>;

export const CreateListingWizardRequestSchema = z.object({
  // Property
  propertyName: z.string().trim().min(2).max(120),
  propertyType: PropertyTypeSchema,
  addressLine1: z.string().trim().min(4).max(200),
  locality: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(80).default('Indore'),
  state: z.string().trim().min(2).max(80).default('Madhya Pradesh'),
  pincode: z.string().trim().regex(/^[0-9]{6}$/, 'Enter valid 6-digit pincode'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  totalFloors: z.number().int().min(1).max(60).default(4),
  hasLift: z.boolean().default(false),
  isGated: z.boolean().default(false),
  powerBackup: z.enum(['none', 'partial', 'full']).default('partial'),
  waterSupply: z.enum(['municipal', 'borewell', 'both']).default('both'),

  // Unit & Optional Room
  unitLabel: z.string().trim().min(1).max(40).default('Unit 101'),
  floorNumber: z.number().int().min(0).max(60).default(1),
  bhkType: BhkTypeSchema,
  furnishing: FurnishingSchema,
  carpetAreaSqft: z.number().int().positive().max(20000).optional(),
  bathroomsCount: z.number().int().min(1).max(10).default(1),
  balconiesCount: z.number().int().min(0).max(10).default(1),
  parking2w: z.number().int().min(0).max(10).default(1),
  parking4w: z.number().int().min(0).max(10).default(0),
  appliances: z.record(z.boolean()).default({}),

  // Room-only fields (used when bhkType === 'private_room')
  roomLabel: z.string().trim().max(60).optional(),
  bathroomType: BathroomTypeSchema.default('attached'),
  kitchenType: KitchenTypeSchema.default('shared'),

  // Listing & True Monthly Cost
  title: z.string().trim().min(6).max(140),
  description: z.string().trim().max(1500).optional(),
  tenantPref: z.array(TenantPrefSchema).min(1).default(['any']),
  petsAllowed: z.boolean().default(false),
  nonVegAllowed: z.boolean().default(true),
  rentMonthlyPaise: z.number().int().positive(),
  depositPaise: z.number().int().nonnegative(),
  maintenancePaise: z.number().int().nonnegative().default(0),
  electricityBasis: ElectricityBasisSchema.default('govt_meter'),
  lockInMonths: z.number().int().min(0).max(36).default(3),
  noticeDays: z.number().int().min(0).max(180).default(30),
  availableFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'availableFrom must be YYYY-MM-DD')
    .refine((v) => {
      const [y, m, d] = v.split('-').map(Number);
      const dt = new Date(Date.UTC(y!, m! - 1, d!));
      return dt.getUTCFullYear() === y && dt.getUTCMonth() === m! - 1 && dt.getUTCDate() === d;
    }, 'availableFrom must be a valid calendar date')
    .default(() => new Date().toISOString().slice(0, 10)),
  instantVisitReady: z.boolean().default(true),
  mediaAssetIds: z.array(z.string()).default([]),
  submitImmediately: z.boolean().default(true),
});
export type CreateListingWizardRequest = z.infer<typeof CreateListingWizardRequestSchema>;

export const UpdateListingStatusRequestSchema = z.object({
  status: z.enum(['active_verified', 'auto_paused', 'occupied', 'delisted', 'pending_verification']),
});
export type UpdateListingStatusRequest = z.infer<typeof UpdateListingStatusRequestSchema>;

export const ListingSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  ownerId: z.string(),
  propertyName: z.string(),
  propertyType: PropertyTypeSchema,
  locality: z.string(),
  city: z.string(),
  state: z.string(),
  pincode: z.string(),
  lat: z.number(),
  lng: z.number(),
  h3Res8: z.string(),
  h3Res9: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  bhkType: BhkTypeSchema,
  isPrivateRoom: z.boolean(),
  furnishing: FurnishingSchema,
  carpetAreaSqft: z.number().nullable(),
  bathroomsCount: z.number(),
  bathroomType: BathroomTypeSchema.nullable(),
  kitchenType: KitchenTypeSchema.nullable(),
  parking2w: z.number(),
  parking4w: z.number(),
  hasLift: z.boolean(),
  isGated: z.boolean(),
  appliances: z.record(z.boolean()),
  tenantPref: z.array(TenantPrefSchema),
  petsAllowed: z.boolean(),
  nonVegAllowed: z.boolean(),
  rentMonthlyPaise: z.number(),
  depositPaise: z.number(),
  maintenancePaise: z.number(),
  electricityBasis: ElectricityBasisSchema,
  lockInMonths: z.number(),
  noticeDays: z.number(),
  availableFrom: z.string(),
  status: ListingStatusSchema,
  verificationTier: VerificationTierSchema,
  instantVisitReady: z.boolean(),
  freshnessScore: z.number(),
  lastConfirmedAt: z.string().nullable(),
  ownerSlaPct: z.number(),
  media: z.array(MediaAssetSchema),
  createdAt: z.string(),
});
export type ListingSummary = z.infer<typeof ListingSummarySchema>;

// --- Search & H3 Map Cluster Contracts (Stage 3) ---
export const SearchSortSchema = z.enum([
  'recommended',
  'price_asc',
  'price_desc',
  'newest',
]);
export type SearchSort = z.infer<typeof SearchSortSchema>;

export const MapClusterItemSchema = z.object({
  h3Cell: z.string(),
  lat: z.number(),
  lng: z.number(),
  count: z.number().int().positive(),
  minRentPaise: z.number().int().positive(),
  avgRentPaise: z.number().int().positive(),
  hasInstantVisit: z.boolean(),
});
export type MapClusterItem = z.infer<typeof MapClusterItemSchema>;

export const MapPinItemSchema = z.object({
  id: z.string(),
  slug: z.string(),
  lat: z.number(),
  lng: z.number(),
  rentMonthlyPaise: z.number().int().positive(),
  bhkType: BhkTypeSchema,
  title: z.string(),
  locality: z.string(),
  instantVisitReady: z.boolean(),
  verificationTier: VerificationTierSchema,
});
export type MapPinItem = z.infer<typeof MapPinItemSchema>;

export const MapClustersResponseSchema = z.object({
  mode: z.enum(['clusters', 'pins']),
  zoom: z.number(),
  totalMatching: z.number().int().nonnegative(),
  clusters: z.array(MapClusterItemSchema),
  pins: z.array(MapPinItemSchema),
  latencyMs: z.number().nonnegative(),
});
export type MapClustersResponse = z.infer<typeof MapClustersResponseSchema>;

export const SearchFacetsSchema = z.object({
  byBhk: z.record(z.number().int().nonnegative()),
  byFurnishing: z.record(z.number().int().nonnegative()),
  instantVisitCount: z.number().int().nonnegative(),
  verifiedCount: z.number().int().nonnegative(),
});
export type SearchFacets = z.infer<typeof SearchFacetsSchema>;

export const SearchListingsResponseSchema = z.object({
  items: z.array(ListingSummarySchema),
  total: z.number().int().nonnegative(),
  nextCursor: z.string().nullable(),
  facets: SearchFacetsSchema,
  priceFairnessById: z.record(
    z.object({
      medianRentPaise: z.number().int().nonnegative(),
      diffPct: z.number(), // negative = cheaper than area median
      label: z.string(),
      anomalySuspect: z.boolean(),
    }),
  ).optional(),
  nearbyAlternatives: z.array(
    z.object({
      name: z.string(),
      slug: z.string(),
      count: z.number().int().nonnegative(),
      medianRentPaise: z.number().int().nonnegative(),
    }),
  ).optional(),
  engine: z.enum(['typesense', 'memory_ranker']),
  latencyMs: z.number().nonnegative(),
});
export type SearchListingsResponse = z.infer<typeof SearchListingsResponseSchema>;

export const LocalitySuggestionSchema = z.object({
  name: z.string(),
  city: z.string(),
  lat: z.number(),
  lng: z.number(),
  count: z.number().int().nonnegative(),
  medianRentPaise: z.number().int().nonnegative(),
});
export type LocalitySuggestion = z.infer<typeof LocalitySuggestionSchema>;

// --- Saved Shortlist, Alerts & Locality SEO Contracts (Stage 4) ---
export const SearchAlertSchema = z.object({
  id: z.string(),
  userId: z.string(),
  label: z.string(),
  locality: z.string().nullable(),
  bhkTypes: z.array(BhkTypeSchema),
  maxRentPaise: z.number().int().positive().nullable(),
  instantVisitOnly: z.boolean(),
  notifyWhatsapp: z.boolean(),
  isActive: z.boolean(),
  createdAt: z.string(),
});
export type SearchAlert = z.infer<typeof SearchAlertSchema>;

export const CreateSearchAlertRequestSchema = z.object({
  label: z.string().trim().min(2).max(100),
  locality: z.string().trim().max(80).optional(),
  bhkTypes: z.array(BhkTypeSchema).default([]),
  maxRentPaise: z.number().int().positive().optional(),
  instantVisitOnly: z.boolean().default(false),
  notifyWhatsapp: z.boolean().default(true),
});
export type CreateSearchAlertRequest = z.infer<typeof CreateSearchAlertRequestSchema>;

export const LocalityPageResponseSchema = z.object({
  slug: z.string(),
  name: z.string(),
  city: z.string(),
  state: z.string(),
  totalListings: z.number().int().nonnegative(),
  instantVisitCount: z.number().int().nonnegative(),
  medianRentPaise: z.number().int().nonnegative(),
  minPrivateRoomPaise: z.number().int().nonnegative().nullable(),
  minFlatPaise: z.number().int().nonnegative().nullable(),
  listings: z.array(ListingSummarySchema),
  siblingLocalities: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      count: z.number().int().nonnegative(),
    }),
  ),
});
export type LocalityPageResponse = z.infer<typeof LocalityPageResponseSchema>;

// --- Visits, Visit Captains & H3 Dispatch Contracts (Stage 5) ---
export const VisitStatusSchema = z.enum([
  'requested',
  'owner_confirmed',
  'captain_dispatched',
  'en_route',
  'checked_in',
  'completed',
  'cancelled_seeker',
  'cancelled_owner',
  'timeout_unavailable',
]);
export type VisitStatus = z.infer<typeof VisitStatusSchema>;

export const DispatchStatusSchema = z.enum([
  'offered',
  'accepted',
  'rejected',
  'expired',
  'completed',
]);
export type DispatchStatus = z.infer<typeof DispatchStatusSchema>;

export const CaptainProfileSchema = z.object({
  userId: z.string(),
  fullName: z.string(),
  isOnline: z.boolean(),
  serviceCity: z.string(),
  lat: z.number(),
  lng: z.number(),
  h3Res9: z.string(),
  rating: z.number(),
  acceptanceRatePct: z.number().int(),
  completedVisits: z.number().int(),
  earningsTodayPaise: z.number().int().nonnegative(),
  bgCheckVerified: z.boolean(),
});
export type CaptainProfile = z.infer<typeof CaptainProfileSchema>;

export const DispatchAssignmentSchema = z.object({
  id: z.string(),
  visitRequestId: z.string(),
  captainId: z.string(),
  captainName: z.string(),
  status: DispatchStatusSchema,
  offeredFeePaise: z.number().int().nonnegative(),
  closeBonusPaise: z.number().int().nonnegative(),
  etaMinutes: z.number().int().nonnegative(),
  distanceMeters: z.number().int().nonnegative(),
  offeredAt: z.string(),
  expiresAt: z.string(),
  respondedAt: z.string().nullable(),
});
export type DispatchAssignment = z.infer<typeof DispatchAssignmentSchema>;

export const VisitSummarySchema = z.object({
  id: z.string(),
  listingId: z.string(),
  listingSlug: z.string(),
  listingTitle: z.string(),
  propertyName: z.string(),
  locality: z.string(),
  propertyLat: z.number(),
  propertyLng: z.number(),
  rentMonthlyPaise: z.number(),
  seekerId: z.string(),
  seekerName: z.string(),
  landlordId: z.string(),
  mode: VisitModeSchema,
  status: VisitStatusSchema,
  scheduledStart: z.string(),
  scheduledEnd: z.string(),
  entryOtp: z.string().nullable(), // Strictly exposed only to Seeker!
  assignedCaptain: z
    .object({
      userId: z.string(),
      fullName: z.string(),
      rating: z.number(),
      lat: z.number(),
      lng: z.number(),
      distanceMeters: z.number().int().nonnegative(),
      etaMinutes: z.number().int().nonnegative(),
    })
    .nullable(),
  activeDispatch: DispatchAssignmentSchema.nullable(),
  checkinAt: z.string().nullable(),
  checkinDistanceMeters: z.number().int().nonnegative().nullable(),
  accuracyRating: z.number().int().min(1).max(5).nullable(),
  feedbackNotes: z.string().nullable(),
  ownerRespondedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type VisitSummary = z.infer<typeof VisitSummarySchema>;

export const CreateVisitRequestSchema = z.object({
  listingId: z.string().min(1),
  mode: VisitModeSchema,
  scheduledStart: z
    .string()
    .refine(
      (v) => /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v)),
      'scheduledStart must be a valid ISO date/time',
    )
    .optional(),
});
export type CreateVisitRequest = z.infer<typeof CreateVisitRequestSchema>;

export const OwnerConfirmVisitRequestSchema = z.object({
  action: z.enum(['confirm', 'decline', 'mark_rented']),
});
export type OwnerConfirmVisitRequest = z.infer<typeof OwnerConfirmVisitRequestSchema>;

export const CaptainDutyRequestSchema = z.object({
  isOnline: z.boolean(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});
export type CaptainDutyRequest = z.infer<typeof CaptainDutyRequestSchema>;

export const DispatchRespondRequestSchema = z.object({
  accept: z.boolean(),
});
export type DispatchRespondRequest = z.infer<typeof DispatchRespondRequestSchema>;

export const CheckinVisitRequestSchema = z.object({
  otp: z.string().trim().regex(/^[0-9]{4}$/, 'Enter 4-digit check-in OTP'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type CheckinVisitRequest = z.infer<typeof CheckinVisitRequestSchema>;

export const CompleteVisitRequestSchema = z.object({
  accuracyRating: z.number().int().min(1).max(5),
  feedbackNotes: z.string().max(600).optional(),
});
export type CompleteVisitRequest = z.infer<typeof CompleteVisitRequestSchema>;

// --- Masked Chat, PII Redaction & Virtual Calls Contracts (Stage 6) ---
export const RedactionReasonSchema = z.enum([
  'phone_number',
  'spelled_phone',
  'email',
  'upi_handle',
  'external_link',
]);
export type RedactionReason = z.infer<typeof RedactionReasonSchema>;

export const ChatMessageSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  senderId: z.string(),
  senderName: z.string(),
  body: z.string(),
  wasRedacted: z.boolean(),
  redactionReasons: z.array(RedactionReasonSchema),
  createdAt: z.string(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const ChatThreadSummarySchema = z.object({
  id: z.string(),
  listingId: z.string(),
  listingSlug: z.string(),
  listingTitle: z.string(),
  locality: z.string(),
  seekerId: z.string(),
  seekerName: z.string(),
  landlordId: z.string(),
  landlordName: z.string(),
  contactUnlocked: z.boolean(),
  lastMessagePreview: z.string().nullable(),
  lastMessageAt: z.string(),
  messageCount: z.number().int().nonnegative(),
  redactedCount: z.number().int().nonnegative(),
});
export type ChatThreadSummary = z.infer<typeof ChatThreadSummarySchema>;

export const CreateChatThreadRequestSchema = z.object({
  listingId: z.string().min(1),
});
export type CreateChatThreadRequest = z.infer<typeof CreateChatThreadRequestSchema>;

export const SendChatMessageRequestSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});
export type SendChatMessageRequest = z.infer<typeof SendChatMessageRequestSchema>;

export const MaskedCallLogSchema = z.object({
  id: z.string(),
  listingId: z.string().nullable(),
  listingTitle: z.string().nullable(),
  callerId: z.string(),
  calleeId: z.string(),
  counterpartyName: z.string(),
  virtualNumber: z.string(),
  provider: z.enum(['exotel_mock', 'exotel_live']),
  durationSec: z.number().int().nonnegative(),
  status: z.enum(['bridging', 'completed', 'no_answer', 'busy', 'failed']),
  createdAt: z.string(),
});
export type MaskedCallLog = z.infer<typeof MaskedCallLogSchema>;

export const InitiateMaskedCallRequestSchema = z.object({
  listingId: z.string().min(1),
  threadId: z.string().optional(),
});
export type InitiateMaskedCallRequest = z.infer<typeof InitiateMaskedCallRequestSchema>;

// --- Offers, Escrow, Agreements, Invoices & Double-Entry Ledger (Stage 7) ---
export const OfferStatusSchema = z.enum([
  'accepted_awaiting_token',
  'token_paid_escrow',
  'kyc_and_esign',
  'move_in_verified',
  'settled',
  'disputed',
  'refunded',
  'cancelled',
]);
export type OfferStatus = z.infer<typeof OfferStatusSchema>;

export const AgreementStatusSchema = z.enum([
  'drafting',
  'awaiting_signatures',
  'partially_signed',
  'completed',
]);
export type AgreementStatus = z.infer<typeof AgreementStatusSchema>;

export const AgreementSummarySchema = z.object({
  id: z.string(),
  offerId: z.string(),
  provider: z.enum(['leegality_mock', 'leegality_live']),
  estampRef: z.string(),
  estampState: z.string(),
  seekerSigned: z.boolean(),
  landlordSigned: z.boolean(),
  sha256Hash: z.string(),
  policeVerifStatus: z.enum(['not_started', 'packet_ready', 'submitted', 'verified']),
  status: AgreementStatusSchema,
  signedAt: z.string().nullable(),
});
export type AgreementSummary = z.infer<typeof AgreementSummarySchema>;

export const InvoiceSummarySchema = z.object({
  id: z.string(),
  invoiceNumber: z.string(),
  offerId: z.string(),
  sacCode: z.string(),
  taxablePaise: z.number().int().nonnegative(),
  cgstPaise: z.number().int().nonnegative(),
  sgstPaise: z.number().int().nonnegative(),
  totalPaise: z.number().int().nonnegative(),
  issuedAt: z.string(),
});
export type InvoiceSummary = z.infer<typeof InvoiceSummarySchema>;

export const LedgerEntrySchema = z.object({
  id: z.string(),
  txnGroupId: z.string(),
  offerId: z.string().nullable(),
  accountCode: z.string(),
  direction: z.enum(['debit', 'credit']),
  amountPaise: z.number().int().positive(),
  currency: z.string(),
  pgReferenceId: z.string().nullable(),
  description: z.string(),
  idempotencyKey: z.string(),
  createdAt: z.string(),
});
export type LedgerEntry = z.infer<typeof LedgerEntrySchema>;

export const OfferLedgerResponseSchema = z.object({
  offerId: z.string(),
  entries: z.array(LedgerEntrySchema),
  totalDebitsPaise: z.number().int().nonnegative(),
  totalCreditsPaise: z.number().int().nonnegative(),
  balanced: z.boolean(),
});
export type OfferLedgerResponse = z.infer<typeof OfferLedgerResponseSchema>;

export const OfferSummarySchema = z.object({
  id: z.string(),
  listingId: z.string(),
  listingSlug: z.string(),
  listingTitle: z.string(),
  propertyName: z.string(),
  locality: z.string(),
  seekerId: z.string(),
  seekerName: z.string(),
  landlordId: z.string(),
  closingCaptainId: z.string().nullable(),
  agreedRentPaise: z.number().int().positive(),
  agreedDepositPaise: z.number().int().nonnegative(),
  agreedMaintPaise: z.number().int().nonnegative(),
  tokenPaise: z.number().int().positive(),
  platformFeePaise: z.number().int().nonnegative(),
  gstPaise: z.number().int().nonnegative(),
  moveInDate: z.string(),
  lockInMonths: z.number().int().nonnegative(),
  status: OfferStatusSchema,
  holdExpiresAt: z.string().nullable(),
  moveInOtp: z.string().nullable(),
  pgOrderId: z.string().nullable(),
  pgPaymentId: z.string().nullable(),
  agreement: AgreementSummarySchema.nullable(),
  invoice: InvoiceSummarySchema.nullable(),
  disputeReason: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type OfferSummary = z.infer<typeof OfferSummarySchema>;

export const CreateOfferRequestSchema = z.object({
  listingId: z.string().min(1),
  tokenPaise: z.number().int().min(100000).max(5000000).default(500000),
  moveInDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'moveInDate must be YYYY-MM-DD')
    .refine((v) => {
      const [y, m, d] = v.split('-').map(Number);
      const dt = new Date(Date.UTC(y!, m! - 1, d!));
      return dt.getUTCFullYear() === y && dt.getUTCMonth() === m! - 1 && dt.getUTCDate() === d;
    }, 'moveInDate must be a valid calendar date')
    .optional(),
  closingCaptainId: z.string().optional(),
});
export type CreateOfferRequest = z.infer<typeof CreateOfferRequestSchema>;

export const MoveInConfirmRequestSchema = z.object({
  otp: z.string().trim().regex(/^[0-9]{4}$/, 'Enter 4-digit move-in OTP'),
});
export type MoveInConfirmRequest = z.infer<typeof MoveInConfirmRequestSchema>;

export const DisputeOfferRequestSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});
export type DisputeOfferRequest = z.infer<typeof DisputeOfferRequestSchema>;

// --- Trust, Reports, Freshness Sweep, Audit Log & Admin Console (Stage 8) ---
export const ReportReasonSchema = z.enum([
  'fake_photos',
  'already_rented',
  'broker_spam',
  'scam_attempt',
  'unsafe',
]);
export type ReportReason = z.infer<typeof ReportReasonSchema>;

export const ReportFlagSchema = z.object({
  id: z.string(),
  reporterId: z.string(),
  listingId: z.string(),
  listingTitle: z.string(),
  locality: z.string(),
  reason: ReportReasonSchema,
  details: z.string().nullable(),
  status: z.enum(['open', 'resolved_valid', 'dismissed']),
  resolvedBy: z.string().nullable(),
  resolvedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type ReportFlag = z.infer<typeof ReportFlagSchema>;

export const CreateReportRequestSchema = z.object({
  listingId: z.string().min(1),
  reason: ReportReasonSchema,
  details: z.string().trim().max(500).optional(),
});
export type CreateReportRequest = z.infer<typeof CreateReportRequestSchema>;

export const AuditLogEntrySchema = z.object({
  id: z.string(),
  actorId: z.string(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  summary: z.string(),
  createdAt: z.string(),
});
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;

export const FreshnessSweepResultSchema = z.object({
  checked: z.number().int().nonnegative(),
  decayed: z.number().int().nonnegative(),
  warned: z.number().int().nonnegative(),
  autoPaused: z.number().int().nonnegative(),
  ranAt: z.string(),
});
export type FreshnessSweepResult = z.infer<typeof FreshnessSweepResultSchema>;

export const GeoHeatmapCellSchema = z.object({
  locality: z.string(),
  h3Res8: z.string(),
  listingCount: z.number().int().nonnegative(),
  activeCount: z.number().int().nonnegative(),
  staleCount: z.number().int().nonnegative(),
  avgFreshness: z.number().int().nonnegative(),
  instantReadyCount: z.number().int().nonnegative(),
  supplySignal: z.enum(['healthy', 'low_supply', 'stale_risk']),
});
export type GeoHeatmapCell = z.infer<typeof GeoHeatmapCellSchema>;

export const AdminOverviewResponseSchema = z.object({
  stats: z.object({
    totalListings: z.number().int().nonnegative(),
    activeVerified: z.number().int().nonnegative(),
    pendingQueue: z.number().int().nonnegative(),
    staleOrPaused: z.number().int().nonnegative(),
    openReports: z.number().int().nonnegative(),
    disputedEscrows: z.number().int().nonnegative(),
  }),
  pendingListings: z.array(ListingSummarySchema),
  openReports: z.array(ReportFlagSchema),
  disputedOffers: z.array(OfferSummarySchema),
  heatmap: z.array(GeoHeatmapCellSchema),
  auditLogs: z.array(AuditLogEntrySchema),
});
export type AdminOverviewResponse = z.infer<typeof AdminOverviewResponseSchema>;

// --- Auth & DPDP Consent Contracts (Stage 1) ---
export const PhoneE164Schema = z
  .string()
  .trim()
  .regex(/^\+[1-9][0-9]{7,14}$/, 'Use E.164 format, e.g. +919876543211');

export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address')
  .max(160);

export const SendOtpRequestSchema = z.object({
  phoneE164: PhoneE164Schema,
});
export type SendOtpRequest = z.infer<typeof SendOtpRequestSchema>;

export const SendOtpResponseSchema = z.object({
  sent: z.boolean(),
  phoneE164: z.string(),
  expiresInSec: z.number().int().positive(),
  resendAfterSec: z.number().int().positive(),
  devHint: z.string().optional(),
});
export type SendOtpResponse = z.infer<typeof SendOtpResponseSchema>;

export const SendEmailOtpRequestSchema = z.object({
  email: EmailSchema,
});
export type SendEmailOtpRequest = z.infer<typeof SendEmailOtpRequestSchema>;

export const SendEmailOtpResponseSchema = z.object({
  sent: z.boolean(),
  email: z.string(),
  provider: z.enum(['resend', 'brevo', 'dev']),
  expiresInSec: z.number().int().positive(),
  resendAfterSec: z.number().int().positive(),
  devHint: z.string().optional(),
});
export type SendEmailOtpResponse = z.infer<typeof SendEmailOtpResponseSchema>;

export const VerifyEmailOtpRequestSchema = z.object({
  email: EmailSchema,
  otp: z.string().trim().regex(/^[0-9]{6}$/, 'Enter 6-digit OTP'),
  fullName: z.string().trim().min(2).max(120).optional(),
  consents: z
    .array(
      z.object({
        purpose: ConsentPurposeSchema,
        policyVersion: z.string().default('v1.0'),
        granted: z.boolean(),
      }),
    )
    .optional(),
});
export type VerifyEmailOtpRequest = z.infer<typeof VerifyEmailOtpRequestSchema>;

export const GoogleLoginRequestSchema = z.object({
  credential: z.string().trim().min(20, 'Missing Google credential token'),
  consents: z
    .array(
      z.object({
        purpose: ConsentPurposeSchema,
        policyVersion: z.string().default('v1.0'),
        granted: z.boolean(),
      }),
    )
    .optional(),
});
export type GoogleLoginRequest = z.infer<typeof GoogleLoginRequestSchema>;

export const VerifyOtpRequestSchema = z.object({
  phoneE164: PhoneE164Schema,
  otp: z.string().trim().regex(/^[0-9]{6}$/, 'Enter 6-digit OTP'),
  fullName: z.string().trim().min(2).max(120).optional(),
  consents: z
    .array(
      z.object({
        purpose: ConsentPurposeSchema,
        policyVersion: z.string().default('v1.0'),
        granted: z.boolean(),
      }),
    )
    .optional(),
});
export type VerifyOtpRequest = z.infer<typeof VerifyOtpRequestSchema>;

export const RefreshTokenRequestSchema = z.object({
  refreshToken: z.string().min(16).optional(),
});
export type RefreshTokenRequest = z.infer<typeof RefreshTokenRequestSchema>;

export const SwitchRoleRequestSchema = z.object({
  role: UserRoleSchema,
  enableIfMissing: z.boolean().default(false),
});
export type SwitchRoleRequest = z.infer<typeof SwitchRoleRequestSchema>;

export const AuthUserSchema = z.object({
  id: z.string(),
  phoneE164: z.string().nullable(),
  fullName: z.string(),
  email: z.string().nullable(),
  roles: z.array(UserRoleSchema),
  activeRole: UserRoleSchema,
  trustScore: z.number(),
  preferredLang: z.string(),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

export const AuthSessionResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresInSec: z.number().int().positive(),
  storageMode: z.enum(['postgres', 'memory_dev']),
  user: AuthUserSchema,
});
export type AuthSessionResponse = z.infer<typeof AuthSessionResponseSchema>;

export const CreateConsentRequestSchema = z.object({
  purpose: ConsentPurposeSchema,
  policyVersion: z.string().default('v1.0'),
  granted: z.boolean(),
});
export type CreateConsentRequest = z.infer<typeof CreateConsentRequestSchema>;

export const ConsentRecordSchema = z.object({
  id: z.string(),
  userId: z.string(),
  purpose: ConsentPurposeSchema,
  policyVersion: z.string(),
  granted: z.boolean(),
  createdAt: z.string(),
  revokedAt: z.string().nullable(),
});
export type ConsentRecord = z.infer<typeof ConsentRecordSchema>;

// --- Listing & Search Contracts ---
export const TrueMonthlyCostSchema = z.object({
  rentMonthlyPaise: z.number().int().positive(),
  maintenancePaise: z.number().int().nonnegative(),
  depositPaise: z.number().int().nonnegative(),
  electricityBasis: ElectricityBasisSchema,
  platformFeeEstimatePaise: z.number().int().nonnegative(),
});
export type TrueMonthlyCost = z.infer<typeof TrueMonthlyCostSchema>;

export const SearchListingsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  city: z.string().trim().default('Indore'),
  bhk: z.array(BhkTypeSchema).optional(),
  furnishing: z.array(FurnishingSchema).optional(),
  minRent: z.coerce.number().int().nonnegative().optional(),
  maxRent: z.coerce.number().int().positive().optional(),
  verifiedOnly: z.preprocess((v) => v === true || v === 'true' || v === '1', z.boolean()).default(false),
  instantVisitOnly: z.preprocess((v) => v === true || v === 'true' || v === '1', z.boolean()).default(false),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type SearchListingsQuery = z.infer<typeof SearchListingsQuerySchema>;

export const ServiceHealthSchema = z.object({
  status: z.enum(['ok', 'degraded', 'down']),
  latencyMs: z.number().nonnegative().optional(),
  detail: z.string().optional(),
});

export const HealthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  service: z.string(),
  version: z.string(),
  scope: z.literal('rooms_and_flats_v1'),
  timestamp: z.string(),
  devHelpersEnabled: z.boolean().optional(),
  dependencies: z.object({
    postgres: ServiceHealthSchema,
    redis: ServiceHealthSchema,
    typesense: ServiceHealthSchema,
  }),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const ApiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  requestId: z.string().optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
