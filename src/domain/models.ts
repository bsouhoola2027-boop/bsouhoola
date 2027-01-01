import type { Timestamp } from 'firebase/firestore';

export * from '../types';

export type ServiceRequestStatus =
  | 'open'
  | 'offers_received'
  | 'assigned'
  | 'on_the_way'
  | 'arrived'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type OfferStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn';
export type VerificationStatus = 'pending' | 'needs_info' | 'approved' | 'rejected';
export type ReportStatus = 'open' | 'in_review' | 'resolved' | 'dismissed';
export type BadgeType = 'verified_pro' | 'top_rated' | 'trusted_5' | 'trusted_25' | 'fast_responder';

/** /customers/{uid} – Non-PII summary + customer preferences; phone/email stay isolated in /users/{uid}. */
export interface CustomerRecord {
  uid: string;
  userCode: number;
  displayName: string;
  governorate: string;
  city: string;
  district: string;
  totalRequests: number;
  completedRequests: number;
  accountStatus: 'active' | 'suspended' | 'banned';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

/** /service_categories/{categoryId} – High-level grouping for dynamic services catalog. */
export interface ServiceCategoryGroup {
  id: string;
  nameAr: string;
  descriptionAr: string;
  iconKey: string;
  isActive: boolean;
  sortOrder: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

/** /service_requests/{requestId} – Canonical request entity with auto-classification metadata. */
export interface ServiceRequest {
  id: string;
  requestNumber: number;
  clientId: string;
  clientName: string;
  clientCode: number;
  serviceId: string;
  serviceName: string;
  categoryId?: string;
  autoClassifiedServiceId?: string;
  autoClassifiedConfidence?: number;
  governorate: string;
  city: string;
  district: string;
  description: string;
  photoUrl?: string;
  videoUrl?: string;
  videoDurationSec?: number;
  audioUrl?: string;
  status: ServiceRequestStatus;
  selectedProviderId?: string;
  selectedProviderName?: string;
  selectedOfferId?: string;
  estimatedArrivalMin?: number;
  mutualAccepted: boolean;
  rated: boolean;
  offersCount: number;
  notifiedProviderCount?: number;
  orderLat?: number;
  orderLng?: number;
  legacyOrderId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

/** /offers/{offerId} – Provider proposal with optional price estimate & ETA. */
export interface ServiceOffer {
  id: string;
  requestId: string;
  requestNumber: number;
  clientId: string;
  providerId: string;
  providerName: string;
  providerCode: number;
  serviceId: string;
  etaMinutes: number;
  estimatedPriceEgp?: number;
  note?: string;
  status: OfferStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

/** /ratings/{ratingId} – Verified rating tied to a completed request. */
export interface RatingRecord {
  id: string;
  requestId: string;
  requestNumber: number;
  clientId: string;
  clientName: string;
  providerId: string;
  rating: number;
  comment: string;
  createdAt?: Timestamp;
}

/** /badges/{badgeId} – Deterministic ID `{providerId}_{badgeType}` awarded by trusted server logic. */
export interface ProviderBadge {
  id: string;
  providerId: string;
  type: BadgeType;
  labelAr: string;
  descriptionAr: string;
  awardedAt?: Timestamp;
}

/** /provider_verifications/{verificationId} – Admin KYC review queue linked to providers/{uid}. */
export interface ProviderVerificationRecord {
  id: string;
  providerId: string;
  providerName: string;
  userCode: number;
  specialtyId: string;
  specialtyName: string;
  idFrontUrl?: string;
  idBackUrl?: string;
  selfieVideoUrl?: string;
  status: VerificationStatus;
  reviewerNote?: string;
  reviewedBy?: string;
  submittedAt?: Timestamp;
  updatedAt?: Timestamp;
}

/** /admin_settings/{docId} – Central platform configuration (Admin & server only). */
export interface AdminSettingsRecord {
  providerFeeEgp: number;
  currency: string;
  allowNewRegistrations: boolean;
  dispatchRadiusKm: number;
  supportPhone?: string;
  updatedAt?: Timestamp;
}

/** /reports/{reportId} – User complaints, disputes, or abuse reports. */
export interface ReportRecord {
  id: string;
  reporterId: string;
  reporterName: string;
  reporterCode: number;
  targetType: 'provider' | 'client' | 'request' | 'system';
  targetId?: string;
  subject: string;
  description: string;
  status: ReportStatus;
  adminNote?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

/** /audit_logs/{logId} – Append-only trail of critical admin & migration events (no PII/secrets). */
export interface AuditLogRecord {
  id: string;
  actorUid: string;
  actorRole: 'super_admin' | 'admin' | 'system';
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt?: Timestamp;
}

export const BADGE_LABELS_AR: Record<BadgeType, { label: string; description: string }> = {
  verified_pro: {
    label: 'مقدم خدمة موثّق',
    description: 'تم التحقق من الهوية والمستندات واعتماد الحساب من الإدارة.',
  },
  top_rated: {
    label: 'تقييم ممتاز',
    description: 'حصل على متوسط تقييم 4.5 نجوم أو أكثر من 3 تقييمات على الأقل.',
  },
  trusted_5: {
    label: 'فني موثوق',
    description: 'أتم 5 طلبات مكتملة بنجاح عبر منصة بسهولة.',
  },
  trusted_25: {
    label: 'خبير بسهولة',
    description: 'أتم 25 طلباً مكتملاً بنجاح عبر منصة بسهولة.',
  },
  fast_responder: {
    label: 'سرعة استجابة',
    description: 'متوسط وقت استجابة سريع للطلبات في نطاقه الجغرافي.',
  },
};

export const SERVICE_REQUEST_STATUS_LABELS_AR: Record<ServiceRequestStatus, string> = {
  open: 'مفتوح – بانتظار عروض الفنيين',
  offers_received: 'وصلت عروض – اختر مقدم الخدمة',
  assigned: 'تم الاتفاق على التنفيذ',
  on_the_way: 'مقدم الخدمة في الطريق',
  arrived: 'تم الوصول إلى الموقع',
  in_progress: 'قيد التنفيذ',
  completed: 'مكتمل',
  cancelled: 'ملغي',
};

export const OFFER_STATUS_LABELS_AR: Record<OfferStatus, string> = {
  pending: 'قيد انتظار اختيار العميل',
  accepted: 'تم اختيار العرض',
  rejected: 'لم يُختر العرض',
  withdrawn: 'تم سحب العرض',
};
