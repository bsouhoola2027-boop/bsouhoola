import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'client' | 'provider' | 'parts_shop' | 'admin';
export type AdminRoleLevel = 'super_admin' | 'admin';
export type AccountStatus = 'active' | 'suspended' | 'banned';

export interface AdminRecord {
  uid: string;
  email?: string;
  role?: AdminRoleLevel;
  createdAt?: Timestamp;
}
export type ProviderStatus = 'pending' | 'needs_info' | 'approved' | 'rejected' | 'suspended' | 'banned';
export type OrderStatus =
  | 'new'
  | 'provider_accepted'
  | 'accepted'
  | 'on_the_way'
  | 'arrived'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type TicketType =
  | 'client_complaint'
  | 'client_contact'
  | 'provider_complaint'
  | 'provider_contact'
  | 'parts_contact';

export type TicketStatus = 'open' | 'in_review' | 'resolved';
export type FeeStatus = 'due' | 'paid' | 'waived';

export interface ServiceCategory {
  id: string;
  nameAr: string;
  descriptionAr: string;
  iconKey: string;
  imageUrl?: string;
  isActive: boolean;
  sortOrder: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Advertisement {
  id: string;
  title: string;
  subtitle?: string;
  ctaText?: string;
  imageUrl?: string;
  linkUrl?: string;
  isActive: boolean;
  sortOrder: number;
  durationSec: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserProfile {
  uid: string;
  userCode: number;
  displayName: string;
  phone: string;
  email?: string;
  photoUrl?: string;
  primaryRole: UserRole;
  hasProviderAccount: boolean;
  hasPartsShopAccount: boolean;
  governorate: string;
  city: string;
  district: string;
  accountStatus: AccountStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserCodeIndex {
  userId: string;
  userCode: number;
  displayName: string;
  primaryRole: UserRole;
  hasProviderAccount: boolean;
  hasPartsShopAccount: boolean;
  specialtyName?: string;
  governorate: string;
  city: string;
  district: string;
  accountStatus: AccountStatus;
  updatedAt?: Timestamp;
}

export interface ProviderProfile {
  uid: string;
  userCode: number;
  displayName: string;
  specialtyId: string;
  specialtyName: string;
  workplace: string;
  governorate: string;
  city: string;
  district: string;
  bio?: string;
  idFrontUrl?: string;
  idBackUrl?: string;
  selfieVideoUrl?: string;
  latitude?: number;
  longitude?: number;
  specialtyAnswers?: string;
  isAvailable: boolean;
  status: ProviderStatus;
  adminNote?: string;
  ratingSum: number;
  ratingCount: number;
  completedOrders: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PartsShop {
  uid: string;
  userCode: number;
  shopName: string;
  ownerName: string;
  specialtyId: string;
  specialtyName: string;
  governorate: string;
  city: string;
  district: string;
  businessPhone?: string;
  partsSummary?: string;
  isOpen: boolean;
  status: 'pending' | 'approved' | 'suspended' | 'banned';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ServiceOrder {
  id: string;
  orderNumber: number;
  clientId: string;
  clientName: string;
  clientCode: number;
  serviceId: string;
  serviceName: string;
  governorate: string;
  city: string;
  district: string;
  description: string;
  photoUrl?: string;
  videoUrl?: string;
  videoDurationSec?: number;
  audioUrl?: string;
  status: OrderStatus;
  acceptedProviderId?: string;
  acceptedProviderName?: string;
  acceptedProviderCode?: number;
  mutualAccepted: boolean;
  rated: boolean;
  orderLat?: number;
  orderLng?: number;
  notifiedProviderCount?: number;
  acceptedCount?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OrderPrivateContact {
  clientId: string;
  clientPhone: string;
  exactAddress: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
  updatedAt?: Timestamp;
}

export interface OrderResponse {
  providerId: string;
  providerName: string;
  providerCode: number;
  action: 'accepted' | 'rejected';
  note?: string;
  createdAt?: Timestamp;
}

export interface ProviderFee {
  orderId: string;
  orderNumber: number;
  providerId: string;
  providerName: string;
  providerCode: number;
  amountEgp: number;
  status: FeeStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PlatformSettings {
  providerFeeEgp: number;
  currency: string;
  allowNewRegistrations: boolean;
  supportPhone?: string;
  updatedAt?: Timestamp;
}

export interface Review {
  id: string;
  orderId: string;
  orderNumber: number;
  clientId: string;
  clientName: string;
  providerId: string;
  rating: number;
  comment: string;
  createdAt?: Timestamp;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userCode: number;
  userName: string;
  userPhone?: string;
  type: TicketType;
  orderId?: string;
  subject: string;
  message: string;
  status: TicketStatus;
  adminReply?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  title: string;
  body: string;
  orderId?: string;
  isRead: boolean;
  createdAt?: Timestamp;
}

export const ROLE_LABELS_AR: Record<UserRole, string> = {
  client: 'عميل',
  provider: 'مقدم خدمة (فني)',
  parts_shop: 'محل قطع غيار',
  admin: 'الإدارة',
};

export const ORDER_STATUS_LABELS_AR: Record<OrderStatus, string> = {
  new: 'جديد',
  provider_accepted: 'وافق فني – بانتظار تأكيدك',
  accepted: 'تمت الموافقة',
  on_the_way: 'جاري التحرك',
  arrived: 'تم الوصول',
  in_progress: 'قيد التنفيذ',
  completed: 'مكتمل',
  cancelled: 'ملغي',
};

export const PROVIDER_STATUS_LABELS_AR: Record<ProviderStatus, string> = {
  pending: 'قيد مراجعة الإدارة',
  needs_info: 'مطلوب استكمال البيانات',
  approved: 'مقبول ونشط',
  rejected: 'مرفوض',
  suspended: 'موقوف مؤقتاً',
  banned: 'محظور نهائياً',
};

export const CROSS_ROLE_DUPLICATE_ERROR_AR =
  'هذا الرقم أو البريد الإلكتروني مسجل بالفعل بنوع مستخدم آخر.';

export function getAdminOrderStatusLabel(order: ServiceOrder): string {
  switch (order.status) {
    case 'new':
      return (order.notifiedProviderCount ?? 0) > 0
        ? 'تم عرضه على مقدمي الخدمات المتخصصين'
        : 'طلب جديد';
    case 'provider_accepted':
      return 'يوجد مقدم خدمة وافق على الطلب';
    case 'accepted':
      return order.mutualAccepted
        ? 'تم الاتفاق على تنفيذ الخدمة'
        : 'العميل اختار مقدم الخدمة';
    case 'on_the_way':
    case 'arrived':
      return 'تم الاتفاق على تنفيذ الخدمة';
    case 'in_progress':
      return 'الطلب قيد التنفيذ';
    case 'completed':
      return 'تم الانتهاء من الطلب';
    case 'cancelled':
      return 'الطلب ملغي';
    default:
      return ORDER_STATUS_LABELS_AR[order.status];
  }
}

export const ACCOUNT_STATUS_LABELS_AR: Record<AccountStatus, string> = {
  active: 'نشط',
  suspended: 'موقوف مؤقتاً',
  banned: 'محظور نهائياً',
};

export const TICKET_TYPE_LABELS_AR: Record<TicketType, string> = {
  client_complaint: 'شكوى عميل',
  client_contact: 'تواصل عميل مع الإدارة',
  provider_complaint: 'شكوى مقدم خدمة',
  provider_contact: 'تواصل مقدم خدمة مع الإدارة',
  parts_contact: 'تواصل محل قطع غيار',
};

export const TICKET_STATUS_LABELS_AR: Record<TicketStatus, string> = {
  open: 'جديد',
  in_review: 'قيد المراجعة',
  resolved: 'تم الحل',
};

export function formatArabicDate(ts?: Timestamp): string {
  if (!ts) return 'الآن';
  const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date();
  return new Intl.DateTimeFormat('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
