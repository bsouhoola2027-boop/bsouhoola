import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Bell,
  CheckCircle2,
  ClipboardList,
  Copy,
  Home,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Power,
  Receipt,
  Star,
  User as UserIcon,
  UserCheck,
  X,
} from 'lucide-react';
import {
  createTicket,
  ensureProviderFeeRecorded,
  fetchMyAcceptedOrderIds,
  fetchMyRejectedOrderIds,
  fetchProviderReviews,
  getOrderPrivateContact,
  providerAcceptOrder,
  providerAdvanceOrderStatus,
  providerRejectOrder,
  updateProviderProfile,
} from '../lib/db';
import { db, formatFirestoreErrorAr, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  calculateDistanceKm,
  detectNearestEgyptGovernorate,
  formatDistanceKmAr,
  isInsideEgypt,
  isValidCoords,
  ORDER_DISPATCH_RADIUS_KM,
  OUTSIDE_EGYPT_ERROR_AR,
} from '../lib/geo';
import {
  PermissionDeniedModal,
  PermissionPromptModal,
  type PermissionKind,
} from './PermissionPromptModal';
import {
  formatArabicDate,
  ORDER_STATUS_LABELS_AR,
  PROVIDER_STATUS_LABELS_AR,
  TICKET_STATUS_LABELS_AR,
  type AppNotification,
  type OrderPrivateContact,
  type PlatformSettings,
  type ProviderFee,
  type ProviderProfile,
  type Review,
  type ServiceCategory,
  type ServiceOrder,
  type SupportTicket,
  type UserProfile,
} from '../types';
import { toLocalEgyptianDisplay } from '../lib/phone';

export type ProviderTab =
  | 'home'
  | 'inbox'
  | 'my_orders'
  | 'completed'
  | 'notifications'
  | 'reviews'
  | 'fees'
  | 'profile'
  | 'support';

interface ProviderDashboardProps {
  profile: UserProfile;
  provider: ProviderProfile;
  services: ServiceCategory[];
  activeTab: ProviderTab;
  userPhotoUrl?: string | null;
  notifications: AppNotification[];
  unreadCount: number;
  onMarkNotificationRead: (notifId: string) => void;
  onTabChange: (tab: ProviderTab) => void;
}

export const ProviderDashboard: React.FC<ProviderDashboardProps> = ({
  profile,
  provider,
  activeTab,
  userPhotoUrl,
  notifications,
  unreadCount,
  onMarkNotificationRead,
  onTabChange,
}) => {
  const [newOrders, setNewOrders] = useState<ServiceOrder[]>([]);
  const [rejectedIds, setRejectedIds] = useState<Set<string>>(new Set());
  const [acceptedIds, setAcceptedIds] = useState<Set<string>>(new Set());
  const [myOrders, setMyOrders] = useState<ServiceOrder[]>([]);
  const [contactsMap, setContactsMap] = useState<Record<string, OrderPrivateContact>>({});
  const [reviews, setReviews] = useState<Review[]>([]);
  const [fees, setFees] = useState<ProviderFee[]>([]);
  const [currentFeeRate, setCurrentFeeRate] = useState<number>(10);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  const [busy, setBusy] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [permissionPrompt, setPermissionPrompt] = useState<PermissionKind | null>(null);
  const [permissionDenied, setPermissionDenied] = useState<Exclude<PermissionKind, 'files'> | null>(null);

  // Profile edit state (specialty is read-only inside provider account — no app services list shown)
  const [editName, setEditName] = useState(provider.displayName);
  const [editWorkplace, setEditWorkplace] = useState(provider.workplace);
  const [editBio, setEditBio] = useState(provider.bio || '');

  // Ticket form
  const [ticketType, setTicketType] = useState<'provider_contact' | 'provider_complaint'>('provider_contact');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');

  // Estimated arrival time (ETA) per incoming order
  const [etaDrafts, setEtaDrafts] = useState<Record<string, string>>({});

  // Listen to open incoming orders (new or provider_accepted) STRICTLY matching provider's approved specialtyId
  useEffect(() => {
    if (provider.status !== 'approved' || !provider.specialtyId) {
      setNewOrders([]);
      return;
    }
    const q = query(
      collection(db, 'orders'),
      where('status', 'in', ['new', 'provider_accepted']),
      where('serviceId', '==', provider.specialtyId),
      limit(50),
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ServiceOrder, 'id'>) }))
          .sort((a, b) => {
            const ta = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
            const tb = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
            return tb - ta;
          });
        setNewOrders(list);
      },
      () => {
        setNewOrders([]);
      },
    );
  }, [provider.status, provider.specialtyId]);

  useEffect(() => {
    void fetchMyRejectedOrderIds(provider.uid, provider.specialtyId).then(setRejectedIds);
    if (provider.specialtyId && provider.status === 'approved') {
      void fetchMyAcceptedOrderIds(provider.uid, provider.specialtyId).then(setAcceptedIds);
    }
  }, [provider.uid, provider.specialtyId, provider.status]);

  // Listen to orders assigned to this provider
  useEffect(() => {
    const q = query(
      collection(db, 'orders'),
      where('acceptedProviderId', '==', provider.uid),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ServiceOrder, 'id'>) }));
        setMyOrders(list);
        // Fetch private contact ONLY for mutually accepted orders & ensure fee record synced
        list.forEach((order) => {
          if (order.mutualAccepted && order.acceptedProviderId === provider.uid) {
            void getOrderPrivateContact(order.id)
              .then((c) => {
                if (c) {
                  setContactsMap((prev) => ({ ...prev, [order.id]: c }));
                }
              })
              .catch(() => {});
            void ensureProviderFeeRecorded(order, provider);
          }
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders'),
    );
  }, [provider.uid, provider]);

  // Provider fee ledger & live rate (NEVER exposed to clients)
  useEffect(() => {
    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'platform'),
      (snap) => {
        if (snap.exists()) {
          setCurrentFeeRate(Number((snap.data() as PlatformSettings).providerFeeEgp ?? 10));
        }
      },
      () => {},
    );

    const q = query(
      collection(db, 'providerFees'),
      where('providerId', '==', provider.uid),
      limit(60),
    );
    const unsubFees = onSnapshot(
      q,
      (snap) => {
        setFees(snap.docs.map((d) => d.data() as ProviderFee));
      },
      () => {},
    );

    return () => {
      unsubSettings();
      unsubFees();
    };
  }, [provider.uid]);

  // Reviews
  useEffect(() => {
    void fetchProviderReviews(provider.uid).then(setReviews);
  }, [provider.uid, provider.ratingCount]);

  // Tickets
  useEffect(() => {
    const q = query(
      collection(db, 'tickets'),
      where('userId', '==', profile.uid),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    return onSnapshot(
      q,
      (snap) => {
        setTickets(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicket, 'id'>) })));
      },
      () => {},
    );
  }, [profile.uid]);

  const handleToggleAvailability = async () => {
    if (provider.status !== 'approved') {
      setError('لا يمكن تفعيل استقبال الطلبات قبل اعتماد حسابك من الإدارة.');
      return;
    }
    setError('');
    try {
      await updateProviderProfile(provider.uid, provider.userCode, {
        isAvailable: !provider.isAvailable,
      });
      setNotice(!provider.isAvailable ? 'أنت الآن متاح لاستقبال الطلبات الجديدة.' : 'تم إيقاف استقبال الطلبات مؤقتاً.');
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    }
  };

  const handleAccept = async (order: ServiceOrder) => {
    if (provider.status !== 'approved') {
      setError('لا يمكنك الموافقة على الطلبات قبل اعتماد حسابك من الإدارة.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    const etaText = (etaDrafts[order.id] ?? '').trim();
    const note = etaText ? `وقت الوصول المتوقع: ${etaText}` : undefined;
    try {
      await providerAcceptOrder(order, provider, note);
      setAcceptedIds((prev) => new Set([...prev, order.id]));
      setNotice(
        etaText
          ? `تمت موافقتك على الطلب #${order.orderNumber} وإرسال وقت الوصول (${etaText}). ستظهر بيانات العميل فور اختيارك.`
          : `تمت موافقتك على الطلب #${order.orderNumber}. ستظهر بيانات العميل وموقعه الدقيق فور اختيارك من العميل.`,
      );
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (order: ServiceOrder) => {
    setError('');
    try {
      await providerRejectOrder(order, provider);
      setRejectedIds((prev) => new Set([...prev, order.id]));
      setNotice(`تم رفض الطلب #${order.orderNumber} ولن يظهر في صندوقك مجدداً.`);
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    }
  };

  const handleAdvance = async (
    order: ServiceOrder,
    next: 'on_the_way' | 'arrived' | 'in_progress' | 'completed',
  ) => {
    setBusy(true);
    setError('');
    try {
      await providerAdvanceOrderStatus(order, provider, next);
      setNotice(`تم تحديث حالة الطلب #${order.orderNumber} إلى "${ORDER_STATUS_LABELS_AR[next]}".`);
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const executeProviderGpsUpdate = () => {
    setError('');
    setNotice('');
    if (!navigator.geolocation) {
      setError('جهازك لا يدعم تحديد الموقع الجغرافي (GPS).');
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        if (!isInsideEgypt(lat, lng)) {
          setError(OUTSIDE_EGYPT_ERROR_AR);
          setGpsBusy(false);
          return;
        }
        const detected = detectNearestEgyptGovernorate(lat, lng);
        const updates: Parameters<typeof updateProviderProfile>[2] = {
          latitude: lat,
          longitude: lng,
        };
        if (detected) {
          updates.governorate = detected.governorate;
          updates.city = detected.city;
          updates.district = detected.district;
        }
        void updateProviderProfile(provider.uid, provider.userCode, updates)
          .then(() => {
            setNotice('تم تحديث موقعك الجغرافي (GPS) بنجاح. ستظهر لك الطلبات القريبة ضمن نطاق 40 كم.');
          })
          .catch((err) => {
            setError(formatFirestoreErrorAr(err));
          })
          .finally(() => {
            setGpsBusy(false);
          });
      },
      (geoErr) => {
        if (geoErr && geoErr.code === 1) {
          setPermissionDenied('location');
          setError('تم رفض صلاحية الموقع (GPS). يرجى تفعيلها من إعدادات الهاتف لاستقبال الطلبات القريبة.');
        } else {
          setError('تعذّر تحديث الموقع حالياً. تأكد من تشغيل GPS والمحاولة مجدداً.');
        }
        setGpsBusy(false);
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  const handleRequestGpsUpdate = () => {
    setError('');
    setPermissionPrompt('location');
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await updateProviderProfile(provider.uid, provider.userCode, {
        displayName: editName.trim(),
        specialtyId: provider.specialtyId,
        specialtyName: provider.specialtyName,
        workplace: editWorkplace.trim(),
        bio: editBio.trim(),
      });
      setNotice('تم تحديث بياناتك الشخصية بنجاح.');
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSendTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await createTicket({
        user: profile,
        type: ticketType,
        subject: ticketSubject,
        message: ticketMessage,
      });
      setTicketSubject('');
      setTicketMessage('');
      setNotice('تم إرسال رسالتك إلى الإدارة بنجاح.');
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const hasValidProviderGps = isInsideEgypt(provider.latitude, provider.longitude);

  const visibleInbox = newOrders.filter((o) => {
    if (rejectedIds.has(o.id)) return false;
    if (o.clientId === provider.uid) return false;
    if (o.serviceId !== provider.specialtyId) return false;
    if (o.mutualAccepted || o.acceptedProviderId) return false;
    if (isValidCoords(o.orderLat, o.orderLng)) {
      if (!isInsideEgypt(o.orderLat, o.orderLng)) return false;
      if (!hasValidProviderGps) return false;
      const distKm = calculateDistanceKm(
        provider.latitude as number,
        provider.longitude as number,
        o.orderLat as number,
        o.orderLng as number,
      );
      if (distKm > ORDER_DISPATCH_RADIUS_KM) return false;
    }
    return true;
  });

  const completedOrdersList = myOrders.filter((o) => o.status === 'completed');
  const activeAssignedOrdersCount = myOrders.filter(
    (o) => !['completed', 'cancelled'].includes(o.status),
  ).length;
  const completedCount = Math.max(completedOrdersList.length, provider.completedOrders || 0);

  const avgRating =
    provider.ratingCount > 0 ? (provider.ratingSum / provider.ratingCount).toFixed(1) : '—';
  const totalDueEgp = fees.filter((f) => f.status === 'due').reduce((s, f) => s + f.amountEgp, 0);

  const isLocked = provider.status !== 'approved';

  return (
    <div className="space-y-6 pb-20 lg:pb-8">
      {/* Provider Top Summary Card */}
      <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-3xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E6D68] mb-1">
            <span className="font-mono-tabular font-bold text-[#26292B]">كود الفني: {provider.userCode}</span>
            <span aria-hidden="true">·</span>
            <span>{provider.specialtyName}</span>
            <span aria-hidden="true">·</span>
            <span>{PROVIDER_STATUS_LABELS_AR[provider.status]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">★ {avgRating} ({provider.ratingCount})</span>
          </div>
          <h1 className="font-display text-2xl font-extrabold text-[#1D1F21]">
            {provider.displayName}
          </h1>
          <p className="text-sm text-[#50514E] flex flex-wrap items-center gap-2 mt-0.5">
            {provider.workplace && <span>{provider.workplace} ·</span>}
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#2A2D2F]">
              <MapPin className="w-3.5 h-3.5" />
              {hasValidProviderGps ? 'موقع GPS مفعّل' : 'لم يتم تفعيل موقع GPS بعد'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            data-testid="provider-update-gps-btn"
            disabled={gpsBusy}
            onClick={handleRequestGpsUpdate}
            className="inline-flex items-center justify-center gap-2 min-h-[50px] px-5 rounded-xl bg-[#EAE4D8] text-[#26292B] hover:bg-[#DED6C6] text-sm font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <MapPin className="w-4 h-4" />
            {gpsBusy ? 'جاري التحديث...' : 'تحديث موقعي (GPS)'}
          </button>

          <button
            type="button"
            disabled={isLocked}
            onClick={handleToggleAvailability}
            className={`inline-flex items-center justify-center gap-2 min-h-[50px] px-6 rounded-xl text-sm font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
              provider.isAvailable
                ? 'bg-[#2A2D2F] text-[#FAF6EE] hover:bg-[#1D1F21]'
                : 'bg-[#EAE4D8] text-[#26292B] hover:bg-[#DED6C6]'
            }`}
          >
            <Power className="w-4 h-4" />
            {provider.isAvailable ? 'استقبال الطلبات: مفعّل' : 'استقبال الطلبات: متوقف'}
          </button>
        </div>
      </div>

      {provider.status === 'pending' && (
        <div className="p-4 rounded-xl bg-[#FFF8E7] border border-[#E6D096] text-[#6B5326] text-sm">
          <p className="font-bold">حسابك قيد مراجعة الإدارة</p>
          <p className="text-xs mt-1">
            لن تظهر طلبات العملاء حتى يتم اعتماد حسابك وتفعيله من قِبل الإدارة.
          </p>
        </div>
      )}
      {provider.status === 'needs_info' && (
        <div className="p-4 rounded-xl bg-[#FFF8E7] border border-[#E6B86A] text-[#7A4B0E] text-sm space-y-1">
          <p className="font-bold">مطلوب استكمال البيانات لاعتماد حسابك</p>
          {provider.adminNote && (
            <p className="text-xs font-medium">ملاحظة الإدارة: {provider.adminNote}</p>
          )}
          <p className="text-xs">يمكنك تحديث بياناتك من تبويب الملف الشخصي أو التواصل مع الدعم.</p>
        </div>
      )}
      {provider.status === 'rejected' && (
        <div className="p-4 rounded-xl bg-[#FDF2F2] border border-[#E6B8B8] text-[#8B2626] text-sm space-y-1">
          <p className="font-bold">تم رفض طلب انضمامك كمقدم خدمة</p>
          {provider.adminNote && (
            <p className="text-xs">سبب/ملاحظة الإدارة: {provider.adminNote}</p>
          )}
        </div>
      )}
      {(provider.status === 'suspended' || provider.status === 'banned') && (
        <div className="p-4 rounded-xl bg-[#FDF2F2] border border-[#E6B8B8] text-[#8B2626] text-sm space-y-1">
          <p>
            حسابك حالياً في حالة "{PROVIDER_STATUS_LABELS_AR[provider.status]}". تواصل مع الإدارة لإعادة التفعيل.
          </p>
          {provider.adminNote && (
            <p className="text-xs">ملاحظة الإدارة: {provider.adminNote}</p>
          )}
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-[#FDF2F2] border border-[#E6B8B8] text-[#8B2626] text-sm flex items-start justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}
      {notice && (
        <div className="p-4 rounded-xl bg-[#F2F6F0] border border-[#C5D6BF] text-[#2F5227] text-sm flex items-start justify-between gap-3">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* HOME TAB (6 Main Sections matching existing provider design) */}
      {activeTab === 'home' && (
        <div className="space-y-5" data-testid="provider-home-sections">
          {/* Quick Live Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => onTabChange('inbox')}
              className="bg-[#FDFBF7] border border-[#D5CFC4] hover:border-[#2A2D2F] rounded-2xl p-4 text-right transition-colors cursor-pointer"
            >
              <p className="text-xs text-[#6E6D68]">طلبات جديدة</p>
              <p className="font-mono-tabular text-2xl font-extrabold text-[#1D1F21] mt-1">
                {visibleInbox.length}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onTabChange('notifications')}
              className="bg-[#FDFBF7] border border-[#D5CFC4] hover:border-[#2A2D2F] rounded-2xl p-4 text-right transition-colors cursor-pointer"
            >
              <p className="text-xs text-[#6E6D68]">إشعارات غير مقروءة</p>
              <p className="font-mono-tabular text-2xl font-extrabold text-[#1D1F21] mt-1">
                {unreadCount}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onTabChange('completed')}
              className="bg-[#FDFBF7] border border-[#D5CFC4] hover:border-[#2A2D2F] rounded-2xl p-4 text-right transition-colors cursor-pointer"
            >
              <p className="text-xs text-[#6E6D68]">طلبات تم تنفيذها</p>
              <p className="font-mono-tabular text-2xl font-extrabold text-[#2F5227] mt-1">
                {completedCount}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onTabChange('reviews')}
              className="bg-[#FDFBF7] border border-[#D5CFC4] hover:border-[#2A2D2F] rounded-2xl p-4 text-right transition-colors cursor-pointer"
            >
              <p className="text-xs text-[#6E6D68]">متوسط التقييم</p>
              <p className="font-mono-tabular text-2xl font-extrabold text-[#8C6D2E] mt-1">
                ★ {avgRating}
              </p>
            </button>
          </div>

          {/* 6 Main Clickable Sections */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                key: 'profile' as const,
                title: '1. حسابي',
                subtitle: 'البيانات الشخصية، الصورة، التواصل، التخصص، ومناطق العمل',
                badge: `كود ${provider.userCode}`,
                icon: UserIcon,
              },
              {
                key: 'inbox' as const,
                title: '2. طلبات جديدة',
                subtitle: `طلبات العملاء الخاصة بتخصصك (${provider.specialtyName}) فقط`,
                badge: `${visibleInbox.length} طلب`,
                icon: ClipboardList,
              },
              {
                key: 'notifications' as const,
                title: '3. الإشعارات',
                subtitle: 'التنبيهات الخاصة بحسابك والانتقال المباشر للطلب المرتبط',
                badge: unreadCount > 0 ? `${unreadCount} جديد` : `${notifications.length} إشعار`,
                icon: Bell,
              },
              {
                key: 'completed' as const,
                title: '4. طلبات تم تنفيذها',
                subtitle: 'سجل الطلبات المكتملة وتفاصيل كل طلب وحالته',
                badge: `${completedCount} مكتمل`,
                icon: CheckCircle2,
              },
              {
                key: 'reviews' as const,
                title: '5. التقييمات',
                subtitle: `آراء وتعليقات العملاء · متوسط التقييم ★ ${avgRating}`,
                badge: `${provider.ratingCount} تقييم`,
                icon: Star,
              },
              {
                key: 'home' as const,
                title: '6. الصفحة الرئيسية',
                subtitle: activeAssignedOrdersCount > 0
                  ? `ملخص سريع · لديك ${activeAssignedOrdersCount} طلب جاري التنفيذ`
                  : 'ملخص سريع لحسابك وطلباتك وإشعاراتك وتقييماتك',
                badge: activeAssignedOrdersCount > 0 ? `${activeAssignedOrdersCount} جاري` : 'الآن',
                icon: Home,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  data-testid={`provider-section-${item.key}`}
                  onClick={() => onTabChange(item.key === 'home' && activeAssignedOrdersCount > 0 ? 'my_orders' : item.key)}
                  className="bg-[#FDFBF7] border border-[#D5CFC4] hover:border-[#2A2D2F] rounded-2xl p-5 text-right flex flex-col justify-between gap-4 transition-colors cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3 w-full">
                    <div className="w-11 h-11 rounded-xl bg-[#EAE4D8] text-[#26292B] flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="font-mono-tabular text-xs font-bold text-[#2A2D2F] bg-[#F3ECDD] border border-[#D5CFC4] px-2.5 py-1 rounded-lg">
                      {item.badge}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-display font-bold text-lg text-[#1D1F21]">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[#50514E] leading-relaxed">
                      {item.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {activeAssignedOrdersCount > 0 && (
            <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-display font-bold text-base text-[#1D1F21]">
                  لديك {activeAssignedOrdersCount} طلب حالي قيد المتابعة أو التنفيذ
                </p>
                <p className="text-xs text-[#6E6D68] mt-0.5">
                  افتح سجل الطلبات الحالية لتحديث حالة التنفيذ والتواصل مع العميل.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onTabChange('my_orders')}
                className="min-h-[44px] px-6 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold hover:bg-[#1D1F21] cursor-pointer"
              >
                عرض الطلبات الجارية
              </button>
            </div>
          )}
        </div>
      )}

      {/* INBOX TAB */}
      {activeTab === 'inbox' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#1D1F21]">
                الطلبات الجديدة ({visibleInbox.length})
              </h2>
              <p className="text-xs text-[#6E6D68]">
                تظهر الطلبات القريبة من موقع GPS الخاص بك ضمن نطاق {ORDER_DISPATCH_RADIUS_KM} كم فقط. لا يظهر رقم هاتف العميل أو موقعه الدقيق قبل الموافقة المتبادلة.
              </p>
            </div>
          </div>

          {!hasValidProviderGps && (
            <div className="bg-[#FFF8E7] border border-[#E6D096] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-sm text-[#6B5326]">
              <span>يرجى تفعيل موقعك عبر GPS الهاتف لتظهر لك طلبات العملاء القريبين منك في تخصصك.</span>
              <button
                type="button"
                disabled={gpsBusy}
                onClick={handleRequestGpsUpdate}
                className="min-h-[40px] px-4 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-xs font-bold cursor-pointer shrink-0"
              >
                تحديد موقعي الآن (GPS)
              </button>
            </div>
          )}

          {!provider.isAvailable ? (
            <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-8 text-center text-sm text-[#6E6D68]">
              استقبال الطلبات متوقف حالياً. فعّل زر "استقبال الطلبات" بالأعلى لمشاهدة وقبول الطلبات الجديدة.
            </div>
          ) : visibleInbox.length === 0 ? (
            <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-10 text-center">
              <ClipboardList className="w-10 h-10 text-[#9E9B93] mx-auto mb-3" />
              <p className="font-display font-bold text-lg text-[#26292B]">لا توجد طلبات جديدة لتخصصك الآن</p>
              <p className="text-xs text-[#6E6D68] mt-1">
                ستظهر الطلبات الجديدة هنا تلقائياً فور إرسالها من العملاء دون انتظار موافقة الإدارة.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {visibleInbox.map((order) => (
                <div key={order.id} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E6D68] mb-1">
                        <span className="font-mono-tabular font-bold text-[#26292B]">طلب #{order.orderNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span>{order.serviceName}</span>
                        {isValidCoords(order.orderLat, order.orderLng) &&
                          isValidCoords(provider.latitude, provider.longitude) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 font-bold text-[#2A2D2F]">
                                <MapPin className="w-3 h-3" />
                                يبعد{' '}
                                {formatDistanceKmAr(
                                  calculateDistanceKm(
                                    provider.latitude as number,
                                    provider.longitude as number,
                                    order.orderLat as number,
                                    order.orderLng as number,
                                  ),
                                )}
                              </span>
                            </>
                          )}
                        <span aria-hidden="true">·</span>
                        <span>{formatArabicDate(order.createdAt)}</span>
                      </div>
                      <p className="font-display font-bold text-lg text-[#1D1F21]">
                        {isValidCoords(order.orderLat, order.orderLng) && hasValidProviderGps
                          ? `طلب قريب – يبعد ${formatDistanceKmAr(
                              calculateDistanceKm(
                                provider.latitude as number,
                                provider.longitude as number,
                                order.orderLat as number,
                                order.orderLng as number,
                              ),
                            )}`
                          : 'طلب قريب من موقعك (GPS)'}
                      </p>
                      <p className="text-xs text-[#6E6D68] mt-0.5">
                        العميل: {order.clientName} (كود <span className="font-mono-tabular">{order.clientCode}</span>) · بيانات التواصل والموقع الدقيق مخفية حتى تأكيد الطرفين
                      </p>
                    </div>
                  </div>

                  <p className="text-sm text-[#3A3D3F] leading-relaxed">{order.description}</p>

                  {(order.photoUrl || order.videoUrl || order.audioUrl) && (
                    <div className="flex flex-wrap gap-3">
                      {order.photoUrl && (
                        <a href={order.photoUrl} target="_blank" rel="noreferrer" className="text-xs font-bold text-[#2A2D2F] underline">
                          عرض الصورة
                        </a>
                      )}
                      {order.videoUrl && (
                        <a href={order.videoUrl} target="_blank" rel="noreferrer" className="text-xs font-bold text-[#2A2D2F] underline">
                          مشاهدة الفيديو ({order.videoDurationSec ?? '5–10'} ث)
                        </a>
                      )}
                      {order.audioUrl && (
                        <audio controls src={order.audioUrl} className="h-8 max-w-full" />
                      )}
                    </div>
                  )}

                  <div className="space-y-3 pt-2">
                    {acceptedIds.has(order.id) ? (
                      <div className="min-h-[48px] px-5 rounded-xl bg-[#F2F6F0] border border-[#C5D6BF] text-[#2F5227] text-sm font-bold inline-flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4" />
                        تمت موافقتك – بانتظار اختيار العميل
                      </div>
                    ) : (
                      <>
                        <div className="bg-[#FAF6EE] border border-[#E5E2DC] rounded-xl p-3 space-y-2">
                          <p className="text-xs font-bold text-[#3A3D3F]">وقت الوصول المتوقع (اختياري – يظهر للعميل عند الموافقة)</p>
                          <div className="flex flex-wrap gap-1.5">
                            {['15 دقيقة', '30 دقيقة', '45 دقيقة', 'ساعة'].map((preset) => {
                              const selected = (etaDrafts[order.id] ?? '') === preset;
                              return (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() =>
                                    setEtaDrafts((prev) => ({
                                      ...prev,
                                      [order.id]: selected ? '' : preset,
                                    }))
                                  }
                                  className={`min-h-[34px] px-3 rounded-lg text-xs font-bold cursor-pointer border transition-colors ${
                                    selected
                                      ? 'bg-[#2A2D2F] text-[#FAF6EE] border-[#2A2D2F]'
                                      : 'bg-[#FDFBF7] text-[#3A3D3F] border-[#D5CFC4] hover:bg-[#EAE4D8]'
                                  }`}
                                >
                                  {preset}
                                </button>
                              );
                            })}
                          </div>
                          <input
                            type="text"
                            value={etaDrafts[order.id] ?? ''}
                            onChange={(e) =>
                              setEtaDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                            }
                            maxLength={120}
                            placeholder="أو اكتب وقت وصول مخصص (مثال: خلال ساعتين أو مساءً الساعة 7)"
                            className="w-full min-h-[38px] px-3 rounded-lg bg-[#FDFBF7] border border-[#D0CCC4] text-xs"
                          />
                        </div>
                        <div className="flex flex-wrap gap-3">
                          <button
                            type="button"
                            disabled={busy || isLocked}
                            onClick={() => handleAccept(order)}
                            className="flex-1 sm:flex-none min-h-[48px] px-7 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold hover:bg-[#1D1F21] cursor-pointer disabled:opacity-50"
                          >
                            موافقة على الطلب وإرسال وقت الوصول
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReject(order)}
                            className="min-h-[48px] px-6 rounded-xl bg-[#EAE4D8] text-[#26292B] text-sm font-bold hover:bg-[#DED6C6] cursor-pointer"
                          >
                            رفض
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MY ORDERS TAB */}
      {activeTab === 'my_orders' && (
        <div className="space-y-4">
          <h2 className="font-display text-2xl font-bold text-[#1D1F21]">
            سجل وطلباتي الحالية ({myOrders.length})
          </h2>

          {myOrders.length === 0 ? (
            <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-8 text-center text-sm text-[#6E6D68]">
              لم تقبل أي طلبات بعد.
            </div>
          ) : (
            myOrders.map((order) => {
              const contact = contactsMap[order.id];
              return (
                <div key={order.id} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E6D68] mb-1">
                        <span className="font-mono-tabular font-bold text-[#26292B]">طلب #{order.orderNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span>{order.serviceName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatArabicDate(order.createdAt)}</span>
                      </div>
                      <p className="font-display font-bold text-lg text-[#1D1F21]">
                        {ORDER_STATUS_LABELS_AR[order.status]}
                      </p>
                      {isValidCoords(order.orderLat, order.orderLng) && hasValidProviderGps && (
                        <p className="text-xs text-[#50514E] inline-flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3 h-3" />
                          يبعد{' '}
                          {formatDistanceKmAr(
                            calculateDistanceKm(
                              provider.latitude as number,
                              provider.longitude as number,
                              order.orderLat as number,
                              order.orderLng as number,
                            ),
                          )}
                        </p>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-[#3A3D3F]">{order.description}</p>

                  {/* Unlocked Contact Details ONLY after Mutual Acceptance */}
                  {!order.mutualAccepted ? (
                    <div className="p-3.5 rounded-xl bg-[#F3ECDD] text-xs text-[#50514E]">
                      في انتظار تأكيد العميل للموافقة المتبادلة. ستظهر بيانات الهاتف والعنوان الدقيق هنا تلقائياً فور التأكيد.
                    </div>
                  ) : contact ? (
                    <div className="p-4 rounded-xl bg-[#F2F6F0] border border-[#C5D6BF] space-y-2">
                      <p className="text-xs font-bold text-[#2F5227] flex items-center gap-1.5">
                        <UserCheck className="w-4 h-4" />
                        تمت الموافقة المتبادلة – بيانات تنفيذ الخدمة
                      </p>
                      <div className="flex flex-wrap items-center gap-4 text-sm text-[#1D1F21]">
                        <a
                          href={`tel:${contact.clientPhone}`}
                          dir="ltr"
                          className="inline-flex items-center gap-1.5 font-mono-tabular font-bold underline"
                        >
                          <Phone className="w-4 h-4" />
                          {contact.clientPhone}
                        </a>
                        {contact.exactAddress &&
                          contact.exactAddress !== 'تم تحديد الموقع عبر GPS' && (
                            <span>{contact.exactAddress}</span>
                          )}
                        {contact.landmark && <span className="text-xs text-[#50514E]">({contact.landmark})</span>}
                      </div>
                      {typeof contact.latitude === 'number' && typeof contact.longitude === 'number' && (
                        <div className="flex flex-wrap items-center gap-3 text-xs text-[#2F5227] pt-1">
                          <span className="inline-flex items-center gap-1.5 font-mono-tabular font-bold" dir="ltr">
                            <MapPin className="w-3.5 h-3.5" />
                            {contact.latitude.toFixed(5)}, {contact.longitude.toFixed(5)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const coordsText = `${contact.latitude?.toFixed(5)}, ${contact.longitude?.toFixed(5)}`;
                              void navigator.clipboard?.writeText(coordsText);
                              setNotice('تم نسخ إحداثيات الموقع الجغرافي (GPS) بنجاح.');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#C5D6BF] text-[#2F5227] font-bold hover:bg-[#F2F6F0] cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            نسخ الإحداثيات
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-[#6E6D68]">جاري تحميل بيانات التواصل...</p>
                  )}

                  {/* Big Provider Progression Buttons */}
                  {order.mutualAccepted && !['completed', 'cancelled'].includes(order.status) && (
                    <div className="flex flex-wrap gap-3 pt-2 border-t border-[#E5E2DC]">
                      {order.status === 'accepted' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleAdvance(order, 'on_the_way')}
                          className="flex-1 sm:flex-none min-h-[50px] px-8 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold hover:bg-[#1D1F21] cursor-pointer"
                        >
                          تحركت
                        </button>
                      )}
                      {order.status === 'on_the_way' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleAdvance(order, 'arrived')}
                          className="flex-1 sm:flex-none min-h-[50px] px-8 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold hover:bg-[#1D1F21] cursor-pointer"
                        >
                          وصلت
                        </button>
                      )}
                      {order.status === 'arrived' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleAdvance(order, 'in_progress')}
                          className="flex-1 sm:flex-none min-h-[50px] px-8 rounded-xl bg-[#EAE4D8] text-[#26292B] text-sm font-bold hover:bg-[#DED6C6] cursor-pointer"
                        >
                          بدء التنفيذ
                        </button>
                      )}
                      {['arrived', 'in_progress'].includes(order.status) && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleAdvance(order, 'completed')}
                          className="flex-1 sm:flex-none min-h-[50px] px-8 rounded-xl bg-[#2F5227] text-white text-sm font-bold hover:bg-[#233E1D] cursor-pointer inline-flex items-center justify-center gap-2"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          إنهاء الخدمة
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* COMPLETED ORDERS TAB */}
      {activeTab === 'completed' && (
        <div className="space-y-4" data-testid="provider-completed-orders">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#1D1F21]">
                طلبات تم تنفيذها ({completedOrdersList.length})
              </h2>
              <p className="text-xs text-[#6E6D68]">
                سجل جميع الطلبات التي قمت بإنهائها بنجاح عبر حسابك.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onTabChange('my_orders')}
              className="min-h-[40px] px-4 rounded-xl bg-[#EAE4D8] text-[#26292B] text-xs font-bold hover:bg-[#DED6C6] cursor-pointer"
            >
              عرض الطلبات الجارية ({activeAssignedOrdersCount})
            </button>
          </div>

          {completedOrdersList.length === 0 ? (
            <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-10 text-center">
              <CheckCircle2 className="w-10 h-10 text-[#9E9B93] mx-auto mb-3" />
              <p className="font-display font-bold text-lg text-[#26292B]">لا توجد طلبات مكتملة بعد</p>
              <p className="text-xs text-[#6E6D68] mt-1">
                ستظهر هنا كل الطلبات فور إنهاء تنفيذها بنجاح.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {completedOrdersList.map((order) => (
                <div key={order.id} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E6D68]">
                      <span className="font-mono-tabular font-bold text-[#26292B]">طلب #{order.orderNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span>{order.serviceName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatArabicDate(order.updatedAt || order.createdAt)}</span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#2F5227] bg-[#F2F6F0] border border-[#C5D6BF] px-2.5 py-1 rounded-lg">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {ORDER_STATUS_LABELS_AR[order.status]}
                    </span>
                  </div>
                  <p className="text-sm text-[#3A3D3F]">{order.description}</p>
                  <p className="text-xs text-[#6E6D68]">
                    العميل: {order.clientName} (كود <span className="font-mono-tabular">{order.clientCode}</span>)
                    {order.rated ? ' · تم التقييم من العميل' : ' · بانتظار تقييم العميل'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* NOTIFICATIONS TAB */}
      {activeTab === 'notifications' && (
        <div className="space-y-4" data-testid="provider-notifications">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#1D1F21]">
                الإشعارات ({notifications.length})
              </h2>
              <p className="text-xs text-[#6E6D68]">
                {unreadCount > 0 ? `لديك ${unreadCount} إشعار غير مقروء.` : 'جميع الإشعارات مقروءة.'}
              </p>
            </div>
          </div>

          {notifications.length === 0 ? (
            <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-10 text-center">
              <Bell className="w-10 h-10 text-[#9E9B93] mx-auto mb-3" />
              <p className="font-display font-bold text-lg text-[#26292B]">لا توجد إشعارات حالياً</p>
              <p className="text-xs text-[#6E6D68] mt-1">
                ستصلك هنا تنبيهات الطلبات الجديدة وتحديثات الإدارة لحظياً.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (!n.isRead) onMarkNotificationRead(n.id);
                    if (n.orderId) {
                      const isCompletedOrder = completedOrdersList.some((o) => o.id === n.orderId);
                      if (isCompletedOrder) {
                        onTabChange('completed');
                      } else if (n.title.includes('طلب جديد')) {
                        onTabChange('inbox');
                      } else {
                        onTabChange('my_orders');
                      }
                    }
                  }}
                  className={`w-full text-right rounded-2xl border p-5 transition-colors cursor-pointer space-y-1.5 ${
                    n.isRead
                      ? 'bg-[#FDFBF7] border-[#E5E2DC] hover:border-[#D5CFC4]'
                      : 'bg-[#F3ECDD] border-[#2A2D2F]/35 hover:border-[#2A2D2F]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-display font-bold text-base text-[#1D1F21]">{n.title}</p>
                    {!n.isRead && (
                      <span className="text-[11px] font-bold text-[#FAF6EE] bg-[#2A2D2F] px-2 py-0.5 rounded-md">
                        جديد
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-[#50514E] leading-relaxed">{n.body}</p>
                  <p className="text-xs text-[#6E6D68] pt-0.5">
                    {formatArabicDate(n.createdAt)}
                    {n.orderId ? ' · اضغط لفتح الطلب المرتبط' : ''}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* REVIEWS TAB */}
      {activeTab === 'reviews' && (
        <div className="space-y-4">
          <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-6 flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">تقييمات العملاء</h2>
              <p className="text-xs text-[#6E6D68]">إجمالي الطلبات المكتملة: {provider.completedOrders}</p>
            </div>
            <div className="text-left">
              <p className="font-mono-tabular text-3xl font-bold text-[#1D1F21]">{avgRating}</p>
              <p className="text-xs text-[#6E6D68]">{provider.ratingCount} تقييم</p>
            </div>
          </div>

          {reviews.length === 0 ? (
            <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-8 text-center text-sm text-[#6E6D68]">
              لا توجد تقييمات بعد. ستظهر هنا تقييمات العملاء فور إنهاء الطلبات.
            </div>
          ) : (
            reviews.map((r) => (
              <div key={r.id} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-display font-bold text-base text-[#1D1F21]">{r.clientName}</p>
                  <div className="flex items-center gap-0.5 text-[#8C6D2E]">
                    {Array.from({ length: r.rating }).map((_, i) => (
                      <Star key={i} className="w-4 h-4 fill-[#8C6D2E]" />
                    ))}
                  </div>
                </div>
                {r.comment && <p className="text-sm text-[#50514E]">{r.comment}</p>}
                <p className="text-xs text-[#6E6D68] font-mono-tabular">
                  طلب #{r.orderNumber} · {formatArabicDate(r.createdAt)}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {/* FEES TAB (Provider Only - NEVER visible to Clients) */}
      {activeTab === 'fees' && (
        <div className="space-y-4">
          <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#1D1F21] flex items-center gap-2">
                <Receipt className="w-5 h-5" />
                رسوم المنصة لمقدم الخدمة
              </h2>
              <p className="text-sm text-[#50514E] mt-1">
                لا يوجد اشتراك شهري. الرسوم الحالية هي <strong className="font-mono-tabular">{currentFeeRate} جنيه</strong> فقط عن كل طلب يتم تأكيد قبوله. (لا تظهر هذه الرسوم للعميل).
              </p>
            </div>
            <div className="bg-[#F3ECDD] px-5 py-3 rounded-xl">
              <p className="text-xs text-[#6E6D68]">المستحق حالياً</p>
              <p className="font-mono-tabular text-2xl font-bold text-[#1D1F21]">{totalDueEgp} ج.م</p>
            </div>
          </div>

          {fees.length === 0 ? (
            <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-8 text-center text-sm text-[#6E6D68]">
              لا توجد رسوم مسجلة بعد.
            </div>
          ) : (
            <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F3ECDD] text-[#50514E] text-xs">
                  <tr>
                    <th className="text-right py-3 px-4 font-semibold">رقم الطلب</th>
                    <th className="text-right py-3 px-4 font-semibold">المبلغ</th>
                    <th className="text-right py-3 px-4 font-semibold">الحالة</th>
                    <th className="text-right py-3 px-4 font-semibold">التاريخ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E2DC]">
                  {fees.map((f) => (
                    <tr key={f.orderId}>
                      <td className="py-3 px-4 font-mono-tabular font-semibold">#{f.orderNumber}</td>
                      <td className="py-3 px-4 font-mono-tabular">{f.amountEgp} ج.م</td>
                      <td className="py-3 px-4">
                        {f.status === 'paid' ? 'مدفوع' : f.status === 'waived' ? 'معفى' : 'مستحق'}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#6E6D68]">{formatArabicDate(f.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PROFILE & EDIT TAB (No app services list or specialty selector shown inside provider account) */}
      {activeTab === 'profile' && (
        <div className="max-w-2xl space-y-5" data-testid="provider-profile-view">
          {/* Provider Identity, Photo, Contact Info, Specialty & Work Areas Card */}
          <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-6 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-center gap-4">
              {userPhotoUrl ? (
                <img
                  src={userPhotoUrl}
                  alt={provider.displayName}
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-2xl object-cover border border-[#D5CFC4] shrink-0"
                />
              ) : (
                <div className="w-20 h-20 rounded-2xl bg-[#2A2D2F] text-[#FAF6EE] flex items-center justify-center font-display text-2xl font-extrabold shrink-0">
                  {provider.displayName.trim().slice(0, 1) || 'م'}
                </div>
              )}
              <div className="space-y-1 min-w-0">
                <h2 className="font-display text-xl font-extrabold text-[#1D1F21]">
                  {provider.displayName}
                </h2>
                <p className="text-xs text-[#6E6D68] font-mono-tabular">
                  كود الفني: {provider.userCode} · {PROVIDER_STATUS_LABELS_AR[provider.status]}
                </p>
                <p className="text-xs font-bold text-[#2A2D2F]">
                  التخصص المسجل: {provider.specialtyName}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E5E2DC] text-sm">
              <div className="bg-[#FAF6EE] border border-[#E5E2DC] rounded-xl p-3.5 space-y-1">
                <p className="text-xs text-[#6E6D68] flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5" />
                  رقم الهاتف للتواصل
                </p>
                <p className="font-mono-tabular font-bold text-[#1D1F21]" dir="ltr">
                  {toLocalEgyptianDisplay(profile.phone) || profile.phone || '—'}
                </p>
              </div>
              <div className="bg-[#FAF6EE] border border-[#E5E2DC] rounded-xl p-3.5 space-y-1">
                <p className="text-xs text-[#6E6D68] flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5" />
                  البريد الإلكتروني
                </p>
                <p className="font-mono-tabular text-xs font-bold text-[#1D1F21] truncate" dir="ltr">
                  {profile.email || 'غير مضاف'}
                </p>
              </div>
              <div className="bg-[#FAF6EE] border border-[#E5E2DC] rounded-xl p-3.5 space-y-1">
                <p className="text-xs text-[#6E6D68] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  مناطق العمل
                </p>
                <p className="font-bold text-[#1D1F21]">
                  {provider.workplace || 'محدد عبر موقع GPS'}
                </p>
              </div>
              <div className="bg-[#FAF6EE] border border-[#E5E2DC] rounded-xl p-3.5 space-y-1">
                <p className="text-xs text-[#6E6D68]">ملخص النشاط</p>
                <p className="font-mono-tabular font-bold text-[#1D1F21]">
                  ★ {avgRating} ({provider.ratingCount} تقييم) · {completedCount} منفذ
                </p>
              </div>
            </div>
          </div>

          <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-6 sm:p-8">
            <h3 className="font-display text-lg font-bold text-[#1D1F21] mb-4">تحديث بيانات الملف الشخصي</h3>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-[#3A3D3F] mb-1">الاسم</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#3A3D3F] mb-1">التخصص المسجل</label>
                  <div className="w-full min-h-[46px] px-4 rounded-xl bg-[#EAE4D8] border border-[#D0CCC4] text-sm font-bold text-[#26292B] flex items-center">
                    {provider.specialtyName}
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-[#3A3D3F] mb-1">مكان / منطقة العمل</label>
                <input
                  type="text"
                  required
                  value={editWorkplace}
                  onChange={(e) => setEditWorkplace(e.target.value)}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
                />
              </div>
              <div className="rounded-2xl bg-[#F3ECDD] border border-[#D5CFC4] p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[#1D1F21]">موقع العمل عبر GPS الهاتف</p>
                  <p className="text-xs text-[#50514E] mt-0.5">
                    {hasValidProviderGps
                      ? `الإحداثيات الحالية: ${provider.latitude?.toFixed(5)}, ${provider.longitude?.toFixed(5)}`
                      : 'لم يتم تحديد موقعك بعد — اضغط لتفعيله عبر GPS الهاتف.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={gpsBusy}
                  onClick={handleRequestGpsUpdate}
                  className="min-h-[42px] px-5 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-xs font-bold cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {gpsBusy ? 'جاري التحديث...' : 'تحديث موقعي (GPS)'}
                </button>
              </div>
              <div>
                <label className="block text-sm font-medium text-[#3A3D3F] mb-1">نبذة عن خبرتك</label>
                <textarea
                  rows={3}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
                />
              </div>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[48px] px-8 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold cursor-pointer"
                >
                  {busy ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                </button>
                <button
                  type="button"
                  onClick={() => onTabChange('fees')}
                  className="min-h-[48px] px-5 rounded-xl bg-[#EAE4D8] text-[#26292B] text-sm font-bold cursor-pointer inline-flex items-center gap-2 hover:bg-[#DED6C6]"
                >
                  <Receipt className="w-4 h-4" />
                  الرسوم
                </button>
                <button
                  type="button"
                  onClick={() => onTabChange('support')}
                  className="min-h-[48px] px-5 rounded-xl bg-[#EAE4D8] text-[#26292B] text-sm font-bold cursor-pointer inline-flex items-center gap-2 hover:bg-[#DED6C6]"
                >
                  <MessageSquare className="w-4 h-4" />
                  التواصل مع الإدارة والدعم
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SUPPORT TAB */}
      {activeTab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-6">
            <h2 className="font-display text-xl font-bold text-[#1D1F21] mb-4 flex items-center gap-2">
              <MessageSquare className="w-5 h-5" />
              التواصل مع الإدارة / شكوى
            </h2>
            <form onSubmit={handleSendTicket} className="space-y-4">
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#EAE4D8] rounded-xl">
                <button
                  type="button"
                  onClick={() => setTicketType('provider_contact')}
                  className={`min-h-[40px] rounded-lg text-xs font-bold cursor-pointer ${
                    ticketType === 'provider_contact' ? 'bg-[#FDFBF7] text-[#1D1F21]' : 'text-[#6E6D68]'
                  }`}
                >
                  تواصل مع الإدارة
                </button>
                <button
                  type="button"
                  onClick={() => setTicketType('provider_complaint')}
                  className={`min-h-[40px] rounded-lg text-xs font-bold cursor-pointer ${
                    ticketType === 'provider_complaint' ? 'bg-[#FDFBF7] text-[#1D1F21]' : 'text-[#6E6D68]'
                  }`}
                >
                  تقديم شكوى
                </button>
              </div>
              <input
                type="text"
                required
                value={ticketSubject}
                onChange={(e) => setTicketSubject(e.target.value)}
                placeholder="عنوان الرسالة"
                className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
              />
              <textarea
                rows={4}
                required
                value={ticketMessage}
                onChange={(e) => setTicketMessage(e.target.value)}
                placeholder="اكتب التفاصيل..."
                className="w-full px-4 py-3 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[48px] rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold cursor-pointer"
              >
                إرسال للإدارة
              </button>
            </form>
          </div>
          <div className="lg:col-span-7 space-y-3">
            <h3 className="font-display text-lg font-bold text-[#1D1F21]">الرسائل السابقة</h3>
            {tickets.length === 0 ? (
              <p className="text-sm text-[#6E6D68]">لا توجد رسائل سابقة.</p>
            ) : (
              tickets.map((t) => (
                <div key={t.id} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display font-bold text-base text-[#1D1F21]">{t.subject}</p>
                    <span className="text-xs text-[#6E6D68]">{TICKET_STATUS_LABELS_AR[t.status]}</span>
                  </div>
                  <p className="text-sm text-[#50514E]">{t.message}</p>
                  {t.adminReply && (
                    <div className="p-3.5 rounded-xl bg-[#F3ECDD] text-sm">
                      <span className="text-xs font-bold text-[#6E6D68] block mb-1">رد الإدارة:</span>
                      {t.adminReply}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
      <PermissionPromptModal
        kind={permissionPrompt}
        onCancel={() => setPermissionPrompt(null)}
        onConfirm={() => {
          const kind = permissionPrompt;
          setPermissionPrompt(null);
          if (kind === 'location') {
            executeProviderGpsUpdate();
          }
        }}
      />
      <PermissionDeniedModal
        kind={permissionDenied}
        onClose={() => setPermissionDenied(null)}
        onRetry={
          permissionDenied === 'location'
            ? () => {
                setPermissionDenied(null);
                executeProviderGpsUpdate();
              }
            : undefined
        }
      />
    </div>
  );
};
