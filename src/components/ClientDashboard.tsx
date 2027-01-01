import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowRight,
  Bell,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ClipboardList,
  Headphones,
  Home,
  ImagePlus,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  MessageSquareText,
  Mic,
  Pencil,
  Phone,
  Square,
  SquarePen,
  Star,
  Store,
  Trash2,
  User as UserIcon,
  Video,
  Wrench,
  X,
} from 'lucide-react';
import {
  clientCancelOrder,
  clientConfirmProvider,
  clientDeclineProvider,
  clientSelectAcceptedProvider,
  createServiceOrder,
  createTicket,
  DEFAULT_SERVICES_SEED,
  submitOrderReview,
  updateUserPhotoUrl,
  uploadUserAvatar,
  validateVideoDuration,
} from '../lib/db';
import { db, formatFirestoreErrorAr, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  calculateDistanceKm,
  detectNearestEgyptGovernorate,
  formatDistanceKmAr,
  isInsideEgypt,
  isValidCoords,
  OUTSIDE_EGYPT_ERROR_AR,
  SERVICE_DIAMETER_KM,
  SERVICE_RADIUS_KM,
} from '../lib/geo';
import { EGYPT_PHONE_ERROR, normalizeEgyptianMobile, toLocalEgyptianDisplay } from '../lib/phone';
import {
  PermissionDeniedModal,
  PermissionPromptModal,
  type PermissionKind,
} from './PermissionPromptModal';
import { DynamicAdBanner } from './DynamicAdBanner';
import {
  formatArabicDate,
  ORDER_STATUS_LABELS_AR,
  TICKET_STATUS_LABELS_AR,
  TICKET_TYPE_LABELS_AR,
  type OrderResponse,
  type PartsShop,
  type ProviderProfile,
  type Review,
  type ServiceCategory,
  type ServiceOrder,
  type SupportTicket,
  type UserProfile,
} from '../types';

type ClientTab = 'home' | 'new_order' | 'orders' | 'reviews' | 'account' | 'providers' | 'support';

interface ClientDashboardProps {
  profile: UserProfile;
  services: ServiceCategory[];
  activeTab: ClientTab;
  userPhotoUrl?: string | null;
  unreadCount: number;
  onOpenNotifications: () => void;
  onSignOut: () => void;
  onTabChange: (tab: ClientTab) => void;
  onProviderActivated: () => void;
  onActiveOrdersCountChange?: (count: number) => void;
}

const CORE_SERVICE_PHOTOS: Record<string, string> = Object.fromEntries(
  DEFAULT_SERVICES_SEED.map((svc) => [svc.id, `/assets/services/${svc.id}.jpg`]),
);

const CORE_SERVICE_RANK: Map<string, number> = new Map(
  DEFAULT_SERVICES_SEED.map((svc, idx) => [svc.id, idx]),
);

const LEGACY_PRE_50_NAMES: Record<string, string[]> = {
  nurse: ['ممرض أو ممرضة'],
  tv_screens: ['صيانة شاشات'],
  cctv_cameras: ['فني كاميرات'],
  pc_repair: ['صيانة كمبيوتر'],
  mobile_repair: ['صيانة موبايلات'],
  painter: ['نقاش'],
  gardener: ['بستاني'],
  batteries_tech: ['فني بطاريات'],
  water_filters: ['فلاتر مياه'],
  home_appliances: ['صيانة الأجهزة المنزلية'],
};

const RETIRED_SERVICE_IDS = new Set<string>(['welding_tech']);

const ORDER_STEPS: { key: string; label: string }[] = [
  { key: 'new', label: 'جديد' },
  { key: 'provider_accepted', label: 'موافقة فني' },
  { key: 'accepted', label: 'تم التأكيد' },
  { key: 'on_the_way', label: 'جاري التحرك' },
  { key: 'arrived', label: 'تم الوصول' },
  { key: 'in_progress', label: 'قيد التنفيذ' },
  { key: 'completed', label: 'مكتمل' },
];

interface OrderAcceptedProvidersListProps {
  order: ServiceOrder;
  onSelect: (order: ServiceOrder, response: OrderResponse) => Promise<void>;
  onDeclineLegacy: (order: ServiceOrder) => Promise<void>;
  onConfirmLegacy: (order: ServiceOrder) => Promise<void>;
}

const OrderAcceptedProvidersList: React.FC<OrderAcceptedProvidersListProps> = ({
  order,
  onSelect,
  onDeclineLegacy,
  onConfirmLegacy,
}) => {
  const [responses, setResponses] = useState<OrderResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectingId, setSelectingId] = useState<string | null>(null);

  useEffect(() => {
    const q = query(
      collection(db, 'orders', order.id, 'responses'),
      where('action', '==', 'accepted'),
      limit(50),
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as OrderResponse)
          .sort((a, b) => {
            const ta = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
            const tb = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
            return ta - tb;
          });
        setResponses(list);
        setLoading(false);
      },
      () => {
        setResponses([]);
        setLoading(false);
      },
    );
  }, [order.id]);

  if (loading && !order.acceptedProviderName) {
    return (
      <div className="p-3.5 rounded-2xl bg-[#EFF7FF] border border-[#96C8FF] text-xs font-bold text-[#3F5880]">
        جاري تحميل قائمة مقدمي الخدمة الموافقين...
      </div>
    );
  }

  if (responses.length > 0) {
    return (
      <div className="p-4 rounded-2xl bg-[#EFF7FF] border border-[#96C8FF] space-y-3">
        <p className="font-display font-extrabold text-sm text-[#073486]">
          مقدمو الخدمة الذين وافقوا على طلبك ({responses.length})
        </p>
        <p className="text-xs text-[#3F5880]">
          اختر مقدم الخدمة المناسب لبدء التنفيذ ومشاركة رقم هاتفك وعنوانك الدقيق معه فقط.
        </p>
        <div className="space-y-2.5">
          {responses.map((resp) => (
            <div
              key={resp.providerId}
              className="bg-white border border-[#B5D4FF] rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="min-w-0">
                <p className="font-display font-extrabold text-sm text-[#073486]">
                  {resp.providerName}
                </p>
                <p className="text-xs text-[#3F5880] mt-0.5">
                  كود: <span className="font-mono-tabular font-bold">{resp.providerCode}</span>
                  {' · '}
                  {formatArabicDate(resp.createdAt)}
                </p>
                {resp.note && (
                  <p className="text-xs text-[#073486] mt-1">{resp.note}</p>
                )}
              </div>
              <button
                type="button"
                disabled={selectingId !== null}
                onClick={async () => {
                  setSelectingId(resp.providerId);
                  try {
                    await onSelect(order, resp);
                  } finally {
                    setSelectingId(null);
                  }
                }}
                className="min-h-[40px] px-5 rounded-full bg-[#0B8F20] text-white text-xs font-extrabold cursor-pointer hover:brightness-105 disabled:opacity-60 shrink-0"
              >
                {selectingId === resp.providerId ? 'جاري الاختيار...' : 'اختيار هذا المقدم'}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (order.acceptedProviderName) {
    return (
      <div className="p-4 rounded-2xl bg-[#EFF7FF] border border-[#96C8FF] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="font-display font-extrabold text-sm text-[#073486]">
            وافق {order.acceptedProviderName} على طلبك
          </p>
          <p className="text-xs text-[#3F5880] mt-0.5">
            كود مقدم الخدمة: <span className="font-mono-tabular font-bold">{order.acceptedProviderCode}</span> · عند التأكيد يظهر له رقم هاتفك وعنوانك الدقيق.
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onConfirmLegacy(order)}
            className="min-h-[42px] px-5 rounded-full bg-[#0B8F20] text-white text-xs font-bold cursor-pointer"
          >
            تأكيد الموافقة
          </button>
          <button
            type="button"
            onClick={() => onDeclineLegacy(order)}
            className="min-h-[42px] px-4 rounded-full bg-white border border-[#96C8FF] text-[#073486] text-xs font-bold cursor-pointer"
          >
            رفض
          </button>
        </div>
      </div>
    );
  }

  return null;
};

export const ClientDashboard: React.FC<ClientDashboardProps> = ({
  profile,
  services,
  activeTab,
  userPhotoUrl,
  unreadCount,
  onOpenNotifications,
  onSignOut,
  onTabChange,
  onActiveOrdersCountChange,
}) => {
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [providers, setProviders] = useState<ProviderProfile[]>([]);
  const [partsShops, setPartsShops] = useState<PartsShop[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [myReviews, setMyReviews] = useState<Review[]>([]);

  // Side menu drawer, GPS state & quick request mode
  const [sideMenuOpen, setSideMenuOpen] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsDenied, setGpsDenied] = useState(false);
  const [pendingInputMode, setPendingInputMode] = useState<'text' | 'audio' | 'video' | 'photo' | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarFeedback, setAvatarFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const avatarCameraInputRef = useRef<HTMLInputElement | null>(null);
  const avatarGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const [nearbyModalService, setNearbyModalService] = useState<ServiceCategory | null>(null);
  const [unavailableService, setUnavailableService] = useState<ServiceCategory | null>(null);

  // Selected Service & Order Form State (GPS-only location; no manual gov/city/district entry)
  const [serviceId, setServiceId] = useState(services[0]?.id || '');
  const [gov, setGov] = useState(profile.governorate || 'مصر');
  const [city, setCity] = useState(profile.city || 'GPS');
  const [district, setDistrict] = useState(profile.district || 'GPS');
  const [description, setDescription] = useState('');
  const [contactPhone, setContactPhone] = useState(toLocalEgyptianDisplay(profile.phone));
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const descTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Rating modal
  const [ratingOrder, setRatingOrder] = useState<ServiceOrder | null>(null);
  const [ratingValue, setRatingValue] = useState(5);
  const [ratingComment, setRatingComment] = useState('');

  // Support / Complaint form
  const [ticketType, setTicketType] = useState<'client_complaint' | 'client_contact'>('client_contact');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketOrderId, setTicketOrderId] = useState('');

  // On-demand permission rationale & denied-guidance modals
  const [permissionPrompt, setPermissionPrompt] = useState<{
    kind: PermissionKind;
    action: () => void;
  } | null>(null);
  const [permissionDenied, setPermissionDenied] = useState<Exclude<PermissionKind, 'files'> | null>(null);

  // Filter providers by specialty
  const [filterSvc, setFilterSvc] = useState('');

  useEffect(() => {
    setAvatarFailed(false);
  }, [userPhotoUrl]);

  useEffect(() => {
    if (services.length > 0 && !services.some((s) => s.id === serviceId)) {
      setServiceId(services[0].id);
    }
  }, [services, serviceId]);

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarFeedback(null);
    setAvatarBusy(true);
    try {
      const downloadUrl = await uploadUserAvatar(profile.uid, file);
      await updateUserPhotoUrl(profile.uid, downloadUrl, profile.photoUrl);
      setAvatarFailed(false);
      setAvatarMenuOpen(false);
      setAvatarFeedback({ type: 'success', text: 'تم تحديث الصورة الشخصية بنجاح.' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isCustomAr =
        msg.includes('يرجى اختيار') ||
        msg.includes('حجم الصورة') ||
        msg.includes('تعذّر قراءة') ||
        msg.includes('تعذّر تجهيز') ||
        msg.includes('تعذّر ضغط');
      setAvatarFeedback({
        type: 'error',
        text: isCustomAr ? msg : formatFirestoreErrorAr(err),
      });
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleDeleteAvatar = async () => {
    setAvatarFeedback(null);
    setAvatarBusy(true);
    try {
      await updateUserPhotoUrl(profile.uid, '', profile.photoUrl);
      setAvatarFailed(false);
      setAvatarMenuOpen(false);
      setAvatarFeedback({ type: 'success', text: 'تم حذف الصورة الشخصية.' });
    } catch (err) {
      setAvatarFeedback({ type: 'error', text: formatFirestoreErrorAr(err) });
    } finally {
      setAvatarBusy(false);
    }
  };

  // Live Orders Subscription
  useEffect(() => {
    const q = query(
      collection(db, 'orders'),
      where('clientId', '==', profile.uid),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    return onSnapshot(
      q,
      (snap) => {
        setOrders(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ServiceOrder, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders'),
    );
  }, [profile.uid]);

  // Client submitted reviews
  useEffect(() => {
    const q = query(
      collection(db, 'reviews'),
      where('clientId', '==', profile.uid),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    return onSnapshot(
      q,
      (snap) => {
        setMyReviews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) })));
      },
      (err) => console.warn('Reviews listener warning:', err),
    );
  }, [profile.uid]);

  // Approved Providers Directory & Smart 20km Availability Feed
  useEffect(() => {
    const q = query(
      collection(db, 'providers'),
      where('status', '==', 'approved'),
      limit(500),
    );
    return onSnapshot(
      q,
      (snap) => {
        setProviders(snap.docs.map((d) => d.data() as ProviderProfile));
      },
      (err) => console.warn('Providers fetch warning:', err),
    );
  }, []);

  // Location is strictly on-demand: never auto-request GPS permission on open/login.

  // Approved Spare Parts Shops
  useEffect(() => {
    const q = query(
      collection(db, 'partsShops'),
      where('status', '==', 'approved'),
      limit(50),
    );
    return onSnapshot(
      q,
      (snap) => {
        setPartsShops(snap.docs.map((d) => d.data() as PartsShop));
      },
      (err) => console.warn('Parts shops fetch warning:', err),
    );
  }, []);

  // Client Tickets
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
      (err) => handleFirestoreError(err, OperationType.LIST, 'tickets'),
    );
  }, [profile.uid]);

  // Sync active orders badge to bottom navigation bar
  useEffect(() => {
    if (!onActiveOrdersCountChange) return;
    const count = orders.filter((o) => !['completed', 'cancelled'].includes(o.status)).length;
    onActiveOrdersCountChange(count);
  }, [orders, onActiveOrdersCountChange]);

  // Execute pending quick request mode when entering new_order (strictly through on-demand permission prompt)
  useEffect(() => {
    if (activeTab !== 'new_order' || !pendingInputMode) return;
    const mode = pendingInputMode;
    setPendingInputMode(null);
    const timer = window.setTimeout(() => {
      if (mode === 'text') {
        descTextareaRef.current?.focus();
      } else if (mode === 'photo') {
        setPermissionPrompt({
          kind: 'files',
          action: () => photoInputRef.current?.click(),
        });
      } else if (mode === 'video') {
        setPermissionPrompt({
          kind: 'camera',
          action: () => videoInputRef.current?.click(),
        });
      } else if (mode === 'audio' && !recording) {
        setPermissionPrompt({
          kind: 'microphone',
          action: () => { void executeToggleRecording(); },
        });
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [activeTab, pendingInputMode]);

  const selectedService = useMemo(
    () =>
      services.find((s) => s.id === serviceId) ||
      (DEFAULT_SERVICES_SEED.find((s) => s.id === serviceId) as ServiceCategory | undefined) ||
      services[0] ||
      (DEFAULT_SERVICES_SEED[0] as ServiceCategory),
    [services, serviceId],
  );

  // ALWAYS display all 50 requested services (1..50) merged with live Firestore overrides.
  // Admin image uploads/renames/custom additions reflect live without duplicating any service.
  const orderedServices = useMemo(() => {
    const liveMap = new Map(services.map((s) => [s.id, s]));
    const seenNames = new Set<string>();
    const coreList: ServiceCategory[] = DEFAULT_SERVICES_SEED.map((seed) => {
      const live = liveMap.get(seed.id);
      if (live) {
        const legacyLabels = LEGACY_PRE_50_NAMES[seed.id] || [];
        const resolvedName =
          !live.nameAr || legacyLabels.includes(live.nameAr.trim())
            ? seed.nameAr
            : live.nameAr;
        seenNames.add(resolvedName.trim());
        seenNames.add(seed.nameAr.trim());
        return {
          ...live,
          nameAr: resolvedName,
          sortOrder: seed.sortOrder,
        };
      }
      seenNames.add(seed.nameAr.trim());
      return seed as ServiceCategory;
    });
    const extraAdminServices = services
      .filter(
        (s) =>
          !CORE_SERVICE_RANK.has(s.id) &&
          !RETIRED_SERVICE_IDS.has(s.id) &&
          !seenNames.has(s.nameAr.trim()),
      )
      .sort((a, b) => a.sortOrder - b.sortOrder);
    return [...coreList, ...extraAdminServices];
  }, [services]);

  // Dynamic per-specialty availability map within exact 20 km radius (40 km diameter) inside Egypt
  const nearbyProvidersByService = useMemo(() => {
    const map = new Map<string, Array<{ provider: ProviderProfile; distanceKm: number }>>();
    if (!coords || !isInsideEgypt(coords.lat, coords.lng)) {
      return map;
    }
    for (const provider of providers) {
      if (provider.status !== 'approved') continue;
      if (provider.isAvailable !== true) continue;
      if (!provider.specialtyId) continue;
      if (!isInsideEgypt(provider.latitude, provider.longitude)) continue;

      const distanceKm = calculateDistanceKm(
        coords.lat,
        coords.lng,
        provider.latitude as number,
        provider.longitude as number,
      );
      if (distanceKm > SERVICE_RADIUS_KM) continue;

      const list = map.get(provider.specialtyId) || [];
      list.push({ provider, distanceKm });
      map.set(provider.specialtyId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.distanceKm - b.distanceKm);
    }
    return map;
  }, [coords, providers]);

  const handleOpenService = (svc: ServiceCategory) => {
    setError('');
    setSuccessMsg('');
    const nearby = nearbyProvidersByService.get(svc.id) || [];
    if (nearby.length > 0) {
      setUnavailableService(null);
      setNearbyModalService(svc);
    } else {
      setNearbyModalService(null);
      setUnavailableService(svc);
    }
  };

  const handleStartOrderForService = (svc: ServiceCategory) => {
    setNearbyModalService(null);
    setUnavailableService(null);
    setError('');
    setSuccessMsg('');
    setServiceId(svc.id);
    onTabChange('new_order');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickOrderMode = (mode: 'text' | 'audio' | 'video' | 'photo') => {
    setError('');
    setSuccessMsg('');
    if (!serviceId && orderedServices[0]) {
      setServiceId(orderedServices[0].id);
    }
    setPendingInputMode(mode);
    onTabChange('new_order');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleVideoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dur = await validateVideoDuration(file);
      setVideoFile(file);
      setVideoDuration(dur);
    } catch (err) {
      setVideoFile(null);
      setVideoDuration(null);
      setError(err instanceof Error ? err.message : 'ملف الفيديو غير صالح.');
      e.target.value = '';
    }
  };

  const executeToggleRecording = async () => {
    setError('');
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        setAudioBlob(blob);
        setAudioPreviewUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setRecording(true);
    } catch (err) {
      const name = (err as { name?: string })?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setPermissionDenied('microphone');
      }
      setError('لم يتم منح صلاحية الميكروفون. يمكنك كتابة وصف المشكلة بدلاً من ذلك.');
    }
  };

  const toggleRecording = () => {
    if (recording) {
      void executeToggleRecording();
      return;
    }
    setPermissionPrompt({
      kind: 'microphone',
      action: () => { void executeToggleRecording(); },
    });
  };

  const executeCaptureGps = () => {
    setError('');
    if (!navigator.geolocation) {
      setGpsDenied(true);
      setError('متصفحك لا يدعم تحديد الموقع الجغرافي.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        if (!isValidCoords(lat, lng)) {
          setError('تعذّر قراءة إحداثيات موقعك. حاول مرة أخرى.');
          setGpsLoading(false);
          return;
        }
        if (!isInsideEgypt(lat, lng)) {
          setCoords(null);
          setGpsDenied(false);
          setError(OUTSIDE_EGYPT_ERROR_AR);
          setGpsLoading(false);
          return;
        }
        setCoords({ lat, lng });
        setGpsDenied(false);
        const detected = detectNearestEgyptGovernorate(lat, lng);
        if (detected) {
          setGov(detected.governorate);
          setCity(detected.city);
          setDistrict(detected.district);
        }
        setSuccessMsg(`تم تحديد موقعك الفعلي عبر GPS بنجاح (يتم حساب التوفر داخل نطاق ${SERVICE_DIAMETER_KM} كم).`);
        setGpsLoading(false);
      },
      (geoErr) => {
        setGpsDenied(true);
        if (geoErr && geoErr.code === 1) {
          setPermissionDenied('location');
          setError('تم رفض صلاحية الموقع (GPS). يرجى تفعيلها من إعدادات الهاتف لعرض الخدمات القريبة منك.');
        } else {
          setError('تعذّر الحصول على موقعك الحالي. تأكد من تشغيل GPS والمحاولة مرة أخرى.');
        }
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  const handleCaptureGps = () => {
    setError('');
    setPermissionPrompt({
      kind: 'location',
      action: executeCaptureGps,
    });
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!selectedService) {
      setError('يرجى اختيار خدمة مفعّلة أولاً.');
      return;
    }
    if (description.trim().length < 5) {
      setError('يرجى كتابة وصف مختصر وواضح للمشكلة (5 أحرف على الأقل).');
      return;
    }
    if (!coords || !isInsideEgypt(coords.lat, coords.lng)) {
      setError('يرجى الضغط على زر «تفعيل وتحديد موقعي عبر GPS» أولاً لتوجيه طلبك لأقرب مقدمي الخدمة.');
      return;
    }
    const validPhone = normalizeEgyptianMobile(contactPhone);
    if (!validPhone) {
      setError(EGYPT_PHONE_ERROR);
      return;
    }
    setBusy(true);
    try {
      const { matchedCount } = await createServiceOrder({
        clientProfile: profile,
        serviceId: selectedService.id,
        serviceName: selectedService.nameAr,
        governorate: gov,
        city,
        district,
        description,
        clientPhone: validPhone,
        exactAddress: 'تم تحديد الموقع عبر GPS',
        latitude: coords.lat,
        longitude: coords.lng,
        photoFile,
        videoFile,
        videoDurationSec: videoDuration,
        audioBlob,
      });
      setDescription('');
      setPhotoFile(null);
      setVideoFile(null);
      setVideoDuration(null);
      setAudioBlob(null);
      setAudioPreviewUrl(null);
      if (matchedCount > 0) {
        setSuccessMsg(
          `تم إرسال طلب ${selectedService.nameAr} بنجاح إلى ${matchedCount} من مقدمي الخدمة المعتمدين في هذا التخصص ضمن نطاق 40 كم.`,
        );
      } else {
        setSuccessMsg(
          `لا يوجد مقدم خدمة متاح حالياً في نطاق البحث (40 كم) لتخصص ${selectedService.nameAr}. تم حفظ طلبك وسيظهر تلقائياً عند توفر فني معتمد بالقرب منك.`,
        );
      }
      onTabChange('orders');
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ratingOrder) return;
    setBusy(true);
    setError('');
    try {
      await submitOrderReview(ratingOrder, ratingValue, ratingComment);
      setRatingOrder(null);
      setRatingComment('');
      setRatingValue(5);
      setSuccessMsg('شكراً لك! تم تسجيل تقييمك بنجاح.');
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (ticketSubject.trim().length < 2 || ticketMessage.trim().length < 5) {
      setError('يرجى إدخال عنوان وتفاصيل الرسالة.');
      return;
    }
    setBusy(true);
    try {
      await createTicket({
        user: profile,
        type: ticketType,
        subject: ticketSubject,
        message: ticketMessage,
        orderId: ticketOrderId || undefined,
      });
      setTicketSubject('');
      setTicketMessage('');
      setTicketOrderId('');
      setSuccessMsg('تم إرسال رسالتك إلى الإدارة بنجاح.');
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSelectAcceptedProvider = async (order: ServiceOrder, response: OrderResponse) => {
    setError('');
    setSuccessMsg('');
    try {
      await clientSelectAcceptedProvider(order, response);
      setSuccessMsg(
        `تم اختيار ${response.providerName} لتنفيذ الطلب #${order.orderNumber}. تم فتح بيانات التواصل والعنوان له.`,
      );
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    }
  };

  const completedUnrated = orders.filter((o) => o.status === 'completed' && !o.rated);
  const filteredProviders = providers.filter((p) => {
    if (filterSvc && p.specialtyId !== filterSvc) return false;
    return true;
  });

  const userInitial = (profile.displayName || 'ع').trim().charAt(0);

  return (
    <div dir="rtl" className="w-full pb-24">
      {/* B.souHooLA Branded Client Top Header (Matches attached mockup) */}
      <header className="relative overflow-hidden bg-white pt-2 pb-2 px-3 sm:px-5 sm:rounded-b-3xl sm:shadow-sm">
        {/* Royal blue top wave framing a central white arch */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 130"
          preserveAspectRatio="none"
          className="pointer-events-none absolute top-0 inset-x-0 w-full h-[76px] sm:h-[86px] z-0"
        >
          <path d="M0,0 L1200,0 L1200,72 C980,22 790,10 600,10 C410,10 220,22 0,72 Z" fill="url(#clientTopArchGrad)" />
          <path d="M0,62 C210,18 400,6 600,6 C800,6 990,18 1200,62 L1200,130 L0,130 Z" fill="#FFFFFF" opacity="0.96" />
          <defs>
            <linearGradient id="clientTopArchGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#005AD6" />
              <stop offset="50%" stopColor="#0B77F5" />
              <stop offset="100%" stopColor="#005AD6" />
            </linearGradient>
          </defs>
        </svg>

        <div className="relative z-10 flex items-center justify-between gap-2 pt-1">
          {/* User Profile Avatar with Edit Badge (Right side in RTL) */}
          <button
            type="button"
            onClick={() => onTabChange('account')}
            aria-label="حسابي"
            className="relative shrink-0 cursor-pointer group"
          >
            <div className="w-[54px] h-[54px] sm:w-[60px] sm:h-[60px] rounded-full border-[2.5px] border-[#0066E8] p-[2px] bg-white shadow-[0_4px_12px_rgba(0,70,170,0.22)]">
              <div className="w-full h-full rounded-full overflow-hidden bg-gradient-to-br from-[#0A7AF0] to-[#0B8F20] flex items-center justify-center">
                {userPhotoUrl && !avatarFailed ? (
                  <img
                    src={userPhotoUrl}
                    alt={profile.displayName}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="font-display font-extrabold text-white text-xl">
                    {userInitial}
                  </span>
                )}
              </div>
            </div>
            <span
              aria-hidden="true"
              className="absolute bottom-0 left-0 w-5 h-5 rounded-full bg-[#0066E8] text-white border-2 border-white flex items-center justify-center shadow-sm"
            >
              <Pencil className="w-2.5 h-2.5" />
            </span>
          </button>

          {/* Center B.souHooLA Logo Lockup */}
          <button
            type="button"
            onClick={() => onTabChange('home')}
            className="flex flex-col items-center cursor-pointer"
          >
            <svg width="86" height="30" viewBox="0 0 180 68" fill="none" aria-hidden="true" className="-mb-1">
              <path
                d="M18 48L90 8L162 48"
                stroke="#004DB3"
                strokeWidth="12"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path d="M126 16H140V36" stroke="#004DB3" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
              <rect x="76" y="26" width="12" height="12" rx="1.8" fill="#FBBF24" />
              <rect x="92" y="26" width="12" height="12" rx="1.8" fill="#FBBF24" />
              <rect x="76" y="42" width="12" height="12" rx="1.8" fill="#FBBF24" />
              <rect x="92" y="42" width="12" height="12" rx="1.8" fill="#FBBF24" />
              <path d="M26 60C66 49 114 49 154 60" stroke="#FBBF24" strokeWidth="6" strokeLinecap="round" />
            </svg>
            <span dir="ltr" className="font-display font-extrabold text-[1.5rem] sm:text-[1.85rem] leading-none text-[#0044B8] tracking-tight">
              B.souHoolA
            </span>
            <span className="font-display font-extrabold text-[15px] sm:text-[18px] text-[#087E2A] leading-tight flex items-center gap-1.5 mt-0.5">
              <span className="inline-block w-7 sm:w-9 h-1.5 rounded-full bg-[#FFC107]" />
              بسهولة
              <span className="inline-block w-7 sm:w-9 h-1.5 rounded-full bg-[#FFC107]" />
            </span>
          </button>

          {/* Hamburger Side Menu Button (Left side in RTL) */}
          <button
            type="button"
            data-testid="client-menu-btn"
            onClick={() => setSideMenuOpen(true)}
            aria-label="القائمة الجانبية"
            className="w-11 h-11 rounded-2xl bg-[#F0F7FF] border border-[#CBE0FF] text-[#004DB3] flex items-center justify-center hover:bg-[#DCEBFF] active:scale-95 transition shrink-0 cursor-pointer"
          >
            <Menu className="w-7 h-7" strokeWidth={2.5} />
          </button>
        </div>
      </header>

      {/* Slide-out Client Side Menu Drawer */}
      {sideMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex justify-end"
          onClick={() => setSideMenuOpen(false)}
        >
          <aside
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
            className="w-[290px] max-w-[85vw] h-full bg-white shadow-2xl flex flex-col border-r border-[#D6E7FF]"
          >
            <div className="p-5 bg-gradient-to-l from-[#0052C2] to-[#0A7AF0] text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-full border-2 border-white overflow-hidden bg-white/20 flex items-center justify-center shrink-0">
                  {userPhotoUrl && !avatarFailed ? (
                    <img
                      src={userPhotoUrl}
                      alt={profile.displayName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="font-display font-extrabold text-lg">{userInitial}</span>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="font-display font-extrabold text-sm truncate">{profile.displayName}</p>
                  <p className="text-[11px] text-white/90 font-mono-tabular">كود العميل: {profile.userCode}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSideMenuOpen(false)}
                aria-label="إغلاق القائمة"
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {[
                { label: 'الرئيسية', icon: Home, action: () => onTabChange('home') },
                { label: 'طلباتي', icon: ClipboardList, action: () => onTabChange('orders') },
                { label: 'التقييمات', icon: Star, action: () => onTabChange('reviews') },
                { label: 'الإشعارات', icon: Bell, action: () => onOpenNotifications(), badge: unreadCount },
                { label: 'الفنيون وقطع الغيار', icon: Store, action: () => onTabChange('providers') },
                { label: 'الدعم والمساعدة', icon: Headphones, action: () => onTabChange('support') },
                { label: 'حسابي', icon: UserIcon, action: () => onTabChange('account') },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setSideMenuOpen(false);
                      item.action();
                    }}
                    className="w-full min-h-[46px] px-3.5 rounded-2xl flex items-center justify-between text-[#08245B] font-bold text-sm hover:bg-[#EFF6FF] transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-5 h-5 text-[#0060DF]" />
                      {item.label}
                    </span>
                    {item.badge && item.badge > 0 ? (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#E11D48] text-white text-[11px] font-mono-tabular font-bold flex items-center justify-center">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-[#E6F0FF]">
              <button
                type="button"
                onClick={() => {
                  setSideMenuOpen(false);
                  onSignOut();
                }}
                className="w-full min-h-[46px] px-4 rounded-2xl bg-[#FFF1F2] text-[#BE123C] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#FFE4E6] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                تسجيل الخروج
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Alerts */}
      <div className="px-3 sm:px-2 mt-3 space-y-2">
        {error && (
          <div className="p-3.5 rounded-2xl bg-[#FFF1F2] border border-[#F4B4BB] text-[#9F1239] text-xs font-bold flex items-start justify-between gap-2">
            <span>{error}</span>
            <button type="button" onClick={() => setError('')} className="cursor-pointer shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {successMsg && (
          <div className="p-3.5 rounded-2xl bg-[#ECFDF3] border border-[#A6E3B9] text-[#11642B] text-xs font-bold flex items-start justify-between gap-2">
            <span>{successMsg}</span>
            <button type="button" onClick={() => setSuccessMsg('')} className="cursor-pointer shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* ================= HOME TAB (Exclusive Final Client Design Matching Attached Image) ================= */}
      {activeTab === 'home' && (
        <div className="px-2 sm:px-3 pt-1.5 space-y-2.5 sm:space-y-3">
          {/* Hero Row: Dynamic Advertising Banner + 4 Quick Request Action Buttons */}
          <section className="flex flex-col sm:flex-row items-stretch gap-2">
            {/* Dynamic Rotating Advertising Banner (falls back to B.souHooLA logo & original slogan when empty) */}
            <DynamicAdBanner />

            {/* 4 Quick Request Action Tiles (كتابة نص | تسجيل صوت | تصوير فيديو | التقاط صورة) */}
            <div className="grid grid-cols-4 gap-1.5 sm:flex-1">
              {[
                { key: 'text' as const, label1: 'كتابة', label2: 'نص', icon: SquarePen },
                { key: 'audio' as const, label1: 'تسجيل', label2: 'صوت', icon: Mic },
                { key: 'video' as const, label1: 'تصوير', label2: 'فيديو', icon: Video },
                { key: 'photo' as const, label1: 'التقاط', label2: 'صورة', icon: Camera },
              ].map((btn) => {
                const Icon = btn.icon;
                return (
                  <button
                    key={btn.key}
                    type="button"
                    data-testid={`hero-quick-${btn.key}`}
                    onClick={() => handleQuickOrderMode(btn.key)}
                    className="rounded-2xl bg-gradient-to-b from-white to-[#EEF6FF] border border-[#B5D4FF] shadow-[0_3px_10px_-5px_rgba(0,80,200,0.28)] hover:border-[#0066E8] active:scale-[0.96] transition-all py-2 px-1 flex flex-col items-center justify-center gap-1 min-h-[78px] sm:min-h-[132px] cursor-pointer"
                  >
                    <Icon className="w-7 h-7 sm:w-8 sm:h-8 text-[#0057D6]" strokeWidth={2.2} />
                    <span className="font-display font-extrabold text-[11px] sm:text-[12.5px] leading-[1.15] text-[#08245B] text-center">
                      {btn.label1}
                      <br />
                      {btn.label2}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Horizontal Bar: «اختر الخدمة المطلوبة» + Live Client Location Status */}
          <div className="w-full rounded-full border-[1.5px] border-[#4A96F5] bg-gradient-to-l from-[#0060DF] via-[#0B77F5] to-[#FFFFFF] shadow-[0_4px_12px_-6px_rgba(0,80,200,0.3)] overflow-hidden flex items-stretch min-h-[42px] sm:min-h-[46px]">
            {/* Right side blue title */}
            <div className="px-3.5 sm:px-5 flex items-center justify-center shrink-0">
              <h2 className="font-display font-extrabold text-[13px] sm:text-[16px] text-white whitespace-nowrap drop-shadow-sm">
                اختر الخدمة المطلوبة
              </h2>
            </div>

            {/* Left side clickable location status pill */}
            <button
              type="button"
              data-testid="client-location-toggle"
              onClick={handleCaptureGps}
              disabled={gpsLoading}
              className="flex-1 bg-white/95 hover:bg-[#F0F7FF] rounded-r-full pr-2.5 pl-3 flex items-center justify-center gap-1.5 sm:gap-2 text-[#073486] font-extrabold text-[11.5px] sm:text-[14px] transition cursor-pointer min-w-0"
            >
              {gpsLoading ? (
                <Loader2 className="w-4 h-4 text-[#0060DF] animate-spin shrink-0" />
              ) : (
                <CheckCircle2
                  className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 ${
                    coords ? 'text-[#0B9E38]' : 'text-[#0060DF]'
                  }`}
                />
              )}
              <span className="truncate">
                {gpsLoading
                  ? 'جاري تحديد الموقع...'
                  : coords
                    ? 'الموقع مفعل بنجاح'
                    : gpsDenied
                      ? 'اضغط لتفعيل الموقع الجغرافي (GPS)'
                      : 'اضغط لتفعيل الموقع الجغرافي'}
              </span>
              <MapPin className="w-4 h-4 sm:w-5 sm:h-5 text-[#0060DF] shrink-0 mr-auto" />
            </button>
          </div>

          {/* 4-Column Scrollable Services Grid – All 50 Services Always Visible */}
          <div
            data-testid="services-grid"
            className="grid grid-cols-4 gap-1.5 sm:gap-2.5"
          >
            {orderedServices.map((svc) => {
              const storedUrl = svc.imageUrl || '';
              const isLegacyLocalAsset =
                storedUrl.startsWith('/assets/services/') &&
                (storedUrl.endsWith('.png') || storedUrl.endsWith('.svg'));
              const corePhoto = CORE_SERVICE_PHOTOS[svc.id];
              const rawImg =
                storedUrl && !(isLegacyLocalAsset && corePhoto)
                  ? storedUrl
                  : corePhoto || storedUrl || '';
              const imgSrc = rawImg && !failedImages[svc.id] ? rawImg : '';
              const nearbyList = nearbyProvidersByService.get(svc.id) || [];
              const isLit = nearbyList.length > 0;
              return (
                <button
                  key={svc.id}
                  type="button"
                  data-testid={`service-card-${svc.id}`}
                  data-available={isLit ? 'true' : 'false'}
                  onClick={() => handleOpenService(svc)}
                  className={`group rounded-[14px] sm:rounded-[16px] overflow-hidden active:scale-[0.96] transition-all flex flex-col cursor-pointer relative ${
                    isLit
                      ? 'bg-white border-2 border-[#0066F5] ring-1 ring-[#4BA3FF]/70 shadow-[0_0_16px_-2px_rgba(0,110,255,0.52)] hover:shadow-[0_0_22px_-1px_rgba(0,110,255,0.72)]'
                      : 'bg-[#F1F5F9] border border-[#CBD5E1] shadow-[0_2px_6px_-4px_rgba(15,23,42,0.18)] hover:border-[#94A3B8]'
                  }`}
                >
                  <div className="w-full aspect-[16/10] bg-[#E2E8F0] overflow-hidden relative">
                    {imgSrc ? (
                      <img
                        src={imgSrc}
                        alt={svc.nameAr}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [svc.id]: true }))
                        }
                        className={`w-full h-full object-cover object-top transition-all duration-300 ${
                          isLit
                            ? 'grayscale-0 opacity-100 group-hover:scale-105'
                            : 'grayscale opacity-50 contrast-90'
                        }`}
                      />
                    ) : (
                      <div
                        className={`w-full h-full flex items-center justify-center ${
                          isLit
                            ? 'bg-gradient-to-br from-[#EAF3FF] to-[#D4E8FF] text-[#0060DF]'
                            : 'bg-[#E2E8F0] text-[#94A3B8]'
                        }`}
                      >
                        <Wrench className="w-6 h-6" />
                      </div>
                    )}
                    {isLit && (
                      <span
                        title={`${nearbyList.length} متاح بالقرب منك`}
                        className="absolute top-1 left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#0066F5] border border-white text-white text-[9.5px] font-mono-tabular font-extrabold flex items-center justify-center shadow-[0_0_10px_rgba(0,102,245,0.85)]"
                      >
                        {nearbyList.length}
                      </span>
                    )}
                  </div>
                  <div
                    className={`flex-1 w-full min-h-[36px] sm:min-h-[44px] px-1 py-1 flex items-center justify-center text-center transition-colors ${
                      isLit
                        ? 'bg-gradient-to-b from-[#0B73ED] to-[#0052C8]'
                        : 'bg-[#EEF1F5]'
                    }`}
                  >
                    <span
                      className={`font-display font-extrabold text-[9.5px] sm:text-[12px] leading-[1.18] line-clamp-2 ${
                        isLit ? 'text-white drop-shadow-sm' : 'text-[#64748B]'
                      }`}
                    >
                      {svc.nameAr}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Bottom Royal-Blue Quick Send Banner matching attached mockup */}
          <section className="rounded-[22px] sm:rounded-[26px] bg-gradient-to-l from-[#0050C8] via-[#0B71EB] to-[#005AD6] border border-[#7DB6FF] p-2.5 sm:p-3.5 shadow-[0_10px_22px_-10px_rgba(0,70,180,0.45)] space-y-2">
            <h3 className="font-display font-extrabold text-[14px] sm:text-[16px] text-white text-center leading-tight">
              أرسل ما تحتاجه بكل سهولة
            </h3>

            <div className="flex flex-col sm:flex-row items-stretch gap-2">
              <div className="grid grid-cols-4 gap-1.5 flex-[1.5]">
                {[
                  {
                    key: 'audio' as const,
                    label1: 'تسجيل',
                    label2: 'صوت',
                    icon: Mic,
                    cardCls: 'bg-[#EDF5FF] border-[#8EC0FF]',
                    iconCls: 'text-[#0066E8]',
                  },
                  {
                    key: 'video' as const,
                    label1: 'تصوير',
                    label2: 'فيديو',
                    icon: Video,
                    cardCls: 'bg-[#F0F0FF] border-[#B2B8FF]',
                    iconCls: 'text-[#5A3EE0]',
                  },
                  {
                    key: 'photo' as const,
                    label1: 'التقاط',
                    label2: 'صورة',
                    icon: Camera,
                    cardCls: 'bg-[#EAFAF1] border-[#86E2B0]',
                    iconCls: 'text-[#008C3F]',
                  },
                  {
                    key: 'text' as const,
                    label1: 'كتابة',
                    label2: 'نص',
                    icon: MessageSquareText,
                    cardCls: 'bg-[#FFF0F6] border-[#F8A8C9]',
                    iconCls: 'text-[#E11D64]',
                  },
                ].map((btn) => {
                  const Icon = btn.icon;
                  return (
                    <button
                      key={btn.key}
                      type="button"
                      data-testid={`bottom-quick-${btn.key}`}
                      onClick={() => handleQuickOrderMode(btn.key)}
                      className={`rounded-2xl border shadow-sm py-2 px-1 flex flex-col items-center justify-center gap-1 min-h-[68px] hover:brightness-95 active:scale-[0.96] transition cursor-pointer ${btn.cardCls}`}
                    >
                      <Icon className={`w-6 h-6 sm:w-7 sm:h-7 ${btn.iconCls}`} strokeWidth={2.3} />
                      <span className="font-display font-extrabold text-[10.5px] sm:text-[12px] leading-[1.15] text-[#08245B] text-center">
                        {btn.label1}
                        <br />
                        {btn.label2}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="sm:flex-1 rounded-2xl bg-white/95 px-3 py-2 flex items-center justify-center text-center shadow-sm">
                <p className="font-display font-extrabold text-[11.5px] sm:text-[12.5px] text-[#08245B] leading-snug">
                  طلبك يُرسل مباشرةً إلى الفنيين ويظهر تلقائياً في «طلباتي»
                </p>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ================= DEDICATED SERVICE REQUEST PAGE ================= */}
      {activeTab === 'new_order' && (
        <div className="px-3 sm:px-2 pt-3 max-w-2xl mx-auto space-y-4">
          <button
            type="button"
            onClick={() => onTabChange('home')}
            className="inline-flex items-center gap-2 text-sm font-extrabold text-[#073486] hover:text-[#0060DF] cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            العودة إلى قائمة الخدمات
          </button>

          {/* Selected Service Showcase Banner */}
          {selectedService && (
            <div className="bg-white border-2 border-[#7CC0FF] rounded-3xl overflow-hidden shadow-[0_10px_24px_-12px_rgba(0,80,200,0.3)] flex flex-col sm:flex-row items-stretch">
              <div className="w-full sm:w-44 aspect-[16/10] sm:aspect-auto bg-[#EAF3FF] shrink-0 overflow-hidden">
                {selectedService.imageUrl && !failedImages[selectedService.id] ? (
                  <img
                    src={selectedService.imageUrl}
                    alt={selectedService.nameAr}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#0060DF]">
                    <Wrench className="w-10 h-10" />
                  </div>
                )}
              </div>
              <div className="p-4 sm:p-5 flex flex-col justify-center">
                <span className="text-[11px] font-bold text-[#0B8F20] mb-0.5">
                  الخدمة المختارة
                </span>
                <h2 className="font-display font-extrabold text-2xl text-[#073486]">
                  {selectedService.nameAr}
                </h2>
                <p className="text-xs sm:text-sm text-[#3F5880] mt-1 leading-relaxed">
                  {selectedService.descriptionAr}
                </p>
              </div>
            </div>
          )}

          {/* Order Form */}
          <form
            onSubmit={handleCreateOrder}
            className="bg-white border border-[#CDE3FF] rounded-3xl p-5 sm:p-6 shadow-sm space-y-5"
          >
            <div>
              <label className="block text-sm font-extrabold text-[#073486] mb-1.5">
                تغيير نوع الخدمة (اختياري)
              </label>
              <select
                value={serviceId}
                onChange={(e) => setServiceId(e.target.value)}
                className="w-full min-h-[48px] px-4 rounded-2xl bg-[#F4F9FF] border border-[#96C8FF] text-[#073486] text-sm font-bold focus:outline-none focus:border-[#0060DF]"
              >
                {orderedServices.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nameAr}
                  </option>
                ))}
              </select>
            </div>

            {/* Automatic GPS Location Block (No manual governorate/city/district entry) */}
            <div className="rounded-2xl bg-[#F4F9FF] border border-[#96C8FF] p-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <MapPin className={`w-5 h-5 shrink-0 ${coords ? 'text-[#0B9E38]' : 'text-[#0060DF]'}`} />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[#073486]">
                    {coords ? 'تم تحديد موقعك عبر GPS بنجاح ✓' : 'مطلوب تحديد موقعك عبر GPS الهاتف'}
                  </p>
                  <p className="text-[11px] text-[#4B6488] leading-snug">
                    {coords
                      ? 'سيُوجَّه الطلب تلقائياً لمقدمي الخدمة القريبين في نفس التخصص (نطاق 40 كم).'
                      : 'لا يلزم إدخال المحافظة أو المدينة أو العنوان يدوياً.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="order-gps-btn"
                onClick={handleCaptureGps}
                disabled={gpsLoading}
                className={`min-h-[40px] px-4 rounded-full text-xs font-extrabold cursor-pointer shrink-0 transition ${
                  coords
                    ? 'bg-[#ECFDF3] text-[#0B8F20] border border-[#86EFAC]'
                    : 'bg-[#0060DF] text-white hover:brightness-105'
                }`}
              >
                {gpsLoading ? 'جاري التحديد...' : coords ? 'تحديث الموقع (GPS)' : 'تفعيل وتحديد موقعي'}
              </button>
            </div>

            <div>
              <label className="block text-sm font-extrabold text-[#073486] mb-1.5">
                وصف المشكلة أو احتياجك
              </label>
              <textarea
                ref={descTextareaRef}
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="اشرح المطلوب بوضوح ليصل طلبك إلى مقدمي الخدمة المتخصصين في هذا المجال..."
                className="w-full px-4 py-3 rounded-2xl bg-[#F4F9FF] border border-[#96C8FF] text-[#08245B] text-sm focus:outline-none focus:ring-2 focus:ring-[#0060DF]/20 focus:border-[#0060DF]"
              />
            </div>

            {/* Attachments: Photo, Video (5-10s), Voice */}
            <div className="pt-3 border-t border-[#E4EFFC]">
              <p className="text-sm font-extrabold text-[#073486] mb-3">
                إرفاق صورة أو فيديو أو تسجيل صوتي (اختياري)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                />
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={handleVideoChange}
                />

                <button
                  type="button"
                  onClick={() =>
                    setPermissionPrompt({
                      kind: 'files',
                      action: () => photoInputRef.current?.click(),
                    })
                  }
                  className="min-h-[54px] px-3 rounded-2xl bg-[#F4F9FF] border border-[#96C8FF] hover:bg-[#E4F1FF] transition flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-[#073486] cursor-pointer"
                >
                  <Camera className="w-4 h-4 text-[#0060DF] shrink-0" />
                  <span className="truncate">{photoFile ? photoFile.name : 'إرفاق صورة'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setPermissionPrompt({
                      kind: 'camera',
                      action: () => videoInputRef.current?.click(),
                    })
                  }
                  className="min-h-[54px] px-3 rounded-2xl bg-[#F4F9FF] border border-[#96C8FF] hover:bg-[#E4F1FF] transition flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-[#073486] cursor-pointer"
                >
                  <Video className="w-4 h-4 text-[#0060DF] shrink-0" />
                  <span className="truncate">
                    {videoFile && videoDuration ? `فيديو (${videoDuration} ث)` : 'فيديو (5–10 ثوانٍ)'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={toggleRecording}
                  className={`min-h-[54px] px-3 rounded-2xl border transition flex items-center justify-center gap-2 text-xs sm:text-sm font-bold cursor-pointer ${
                    recording
                      ? 'bg-[#E11D48] text-white border-[#E11D48]'
                      : 'bg-[#F4F9FF] text-[#073486] border-[#96C8FF] hover:bg-[#E4F1FF]'
                  }`}
                >
                  {recording ? <Square className="w-4 h-4 shrink-0" /> : <Mic className="w-4 h-4 text-[#0060DF] shrink-0" />}
                  <span className="truncate">
                    {recording ? 'إيقاف التسجيل' : audioBlob ? 'إعادة التسجيل الصوتي' : 'تسجيل صوتي'}
                  </span>
                </button>
              </div>
              {audioPreviewUrl && (
                <div className="mt-3 flex items-center gap-3">
                  <audio controls src={audioPreviewUrl} className="h-9 flex-1" />
                  <button
                    type="button"
                    onClick={() => { setAudioBlob(null); setAudioPreviewUrl(null); }}
                    className="text-xs font-bold text-[#E11D48] cursor-pointer"
                  >
                    حذف
                  </button>
                </div>
              )}
              <p className="text-[11px] text-[#537099] mt-2">
                يُوجَّه الطلب لمقدمي الخدمة المسجلين في نفس التخصص فقط. بيانات هاتفك وعنوانك الدقيق لا تظهر قبل موافقة الطرفين.
              </p>
            </div>

            {/* Protected Contact Details */}
            <div className="pt-3 border-t border-[#E4EFFC] space-y-2.5">
              <div>
                <label className="block text-xs font-bold text-[#3F5880] mb-1">رقم الهاتف للتواصل</label>
                <input
                  type="tel"
                  dir="ltr"
                  required
                  inputMode="tel"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="01012345678"
                  className="w-full min-h-[46px] px-4 rounded-2xl bg-[#F4F9FF] border border-[#96C8FF] text-sm font-mono-tabular font-bold text-right text-[#073486]"
                />
              </div>
              <p className="text-[11px] text-[#537099] leading-relaxed">
                يتم إرسال موقعك عبر GPS الهاتف ورقم هاتفك فقط لمقدم الخدمة الذي تختاره بعد الموافقة المتبادلة.
              </p>
            </div>

            <button
              type="submit"
              disabled={busy || !selectedService}
              className="w-full min-h-[54px] rounded-full bg-gradient-to-b from-[#0A7AF0] to-[#004CC2] text-white font-display text-base font-extrabold shadow-[0_10px_22px_-8px_rgba(0,80,200,0.55)] hover:brightness-105 active:scale-[0.99] transition cursor-pointer disabled:opacity-60"
            >
              {busy ? 'جاري إرسال الطلب...' : 'إرسال طلب الخدمة الآن'}
            </button>
          </form>
        </div>
      )}

      {/* ================= ORDERS TAB (طلباتي) ================= */}
      {activeTab === 'orders' && (
        <div className="px-3 sm:px-2 pt-3 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-extrabold text-[#073486]">طلباتي</h2>
            <button
              type="button"
              onClick={() => onTabChange('home')}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-5 rounded-full bg-[#0060DF] text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer"
            >
              طلب خدمة جديدة
            </button>
          </div>

          {orders.length === 0 ? (
            <div className="bg-white border border-[#CDE3FF] rounded-3xl p-10 text-center space-y-3 shadow-sm">
              <ClipboardList className="w-10 h-10 text-[#0060DF] opacity-70 mx-auto" />
              <p className="font-display font-extrabold text-lg text-[#073486]">لا توجد طلبات حتى الآن</p>
              <p className="text-sm text-[#4B6488]">اختر الخدمة التي تحتاجها من الرئيسية لبدء أول طلب بسهولة.</p>
              <button
                type="button"
                onClick={() => onTabChange('home')}
                className="min-h-[46px] px-7 rounded-full bg-[#0060DF] text-white text-sm font-bold cursor-pointer"
              >
                تصفح الخدمات
              </button>
            </div>
          ) : (
            <div className="space-y-3.5">
              {orders.map((order) => {
                const currentStepIdx = ORDER_STEPS.findIndex((s) => s.key === order.status);
                return (
                  <div
                    key={order.id}
                    className="bg-white border border-[#CDE3FF] rounded-3xl p-5 space-y-3.5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B6488] mb-1">
                          <span className="font-mono-tabular font-bold text-[#073486]">
                            طلب #{order.orderNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-[#0B8F20]">{order.serviceName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatArabicDate(order.createdAt)}</span>
                        </div>
                        <p className="font-display font-extrabold text-base text-[#073486]">
                          {ORDER_STATUS_LABELS_AR[order.status]}
                        </p>
                        {isValidCoords(order.orderLat, order.orderLng) && (
                          <p className="text-[11px] text-[#537099] mt-0.5 inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-[#0060DF]" />
                            موقع محدد عبر GPS
                          </p>
                        )}
                      </div>
                      {['new', 'provider_accepted', 'accepted'].includes(order.status) && (
                        <button
                          type="button"
                          onClick={() => clientCancelOrder(order)}
                          className="min-h-[36px] px-4 rounded-full bg-[#FFF1F2] text-[#BE123C] text-xs font-bold border border-[#FECDD3] cursor-pointer"
                        >
                          إلغاء الطلب
                        </button>
                      )}
                    </div>

                    <p className="text-sm text-[#1F3A60] leading-relaxed">{order.description}</p>

                    {(order.photoUrl || order.videoUrl || order.audioUrl) && (
                      <div className="flex flex-wrap gap-3 pt-1">
                        {order.photoUrl && (
                          <a href={order.photoUrl} target="_blank" rel="noreferrer" className="text-xs font-bold text-[#0060DF] underline">
                            عرض الصورة المرفقة
                          </a>
                        )}
                        {order.videoUrl && (
                          <a href={order.videoUrl} target="_blank" rel="noreferrer" className="text-xs font-bold text-[#0060DF] underline">
                            مشاهدة الفيديو ({order.videoDurationSec ?? '5–10'} ث)
                          </a>
                        )}
                        {order.audioUrl && (
                          <audio controls src={order.audioUrl} className="h-8 max-w-full" />
                        )}
                      </div>
                    )}

                    {order.status !== 'cancelled' && (
                      <div className="pt-3 border-t border-[#E4EFFC] overflow-x-auto">
                        <div className="flex items-center gap-2 min-w-[480px]">
                          {ORDER_STEPS.map((st, idx) => {
                            const reached = currentStepIdx >= idx;
                            return (
                              <div key={st.key} className="flex-1 flex flex-col items-center text-center">
                                <div
                                  className={`w-full h-1.5 rounded-full mb-1.5 ${
                                    reached ? 'bg-[#0B8F20]' : 'bg-[#DCEBFF]'
                                  }`}
                                />
                                <span
                                  className={`text-[10.5px] whitespace-nowrap ${
                                    reached ? 'font-bold text-[#073486]' : 'text-[#89A0BF]'
                                  }`}
                                >
                                  {st.label}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {order.status === 'provider_accepted' && (
                      <OrderAcceptedProvidersList
                        order={order}
                        onSelect={handleSelectAcceptedProvider}
                        onConfirmLegacy={clientConfirmProvider}
                        onDeclineLegacy={clientDeclineProvider}
                      />
                    )}

                    {order.mutualAccepted && order.acceptedProviderName && (
                      <div className="pt-1 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-[#073486]">
                        <span>
                          مقدم الخدمة: <strong>{order.acceptedProviderName}</strong> · كود{' '}
                          <span className="font-mono-tabular font-bold">{order.acceptedProviderCode}</span>
                        </span>
                        {order.status === 'completed' && !order.rated && (
                          <button
                            type="button"
                            onClick={() => {
                              setRatingOrder(order);
                              setRatingValue(5);
                              setRatingComment('');
                            }}
                            className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-full bg-[#FBBF24] text-[#073486] text-xs font-extrabold cursor-pointer"
                          >
                            <Star className="w-4 h-4 fill-[#073486]" />
                            تقييم الخدمة
                          </button>
                        )}
                        {order.rated && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0B8F20]">
                            <CheckCircle2 className="w-4 h-4" />
                            تم التقييم
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= REVIEWS TAB (التقييمات) ================= */}
      {activeTab === 'reviews' && (
        <div className="px-3 sm:px-2 pt-3 space-y-5">
          <h2 className="font-display text-2xl font-extrabold text-[#073486]">التقييمات</h2>

          {completedUnrated.length > 0 && (
            <div className="space-y-3">
              <p className="text-sm font-bold text-[#0B8F20]">طلبات مكتملة بانتظار تقييمك</p>
              {completedUnrated.map((ord) => (
                <div
                  key={ord.id}
                  className="bg-white border-2 border-[#FBBF24] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm"
                >
                  <div>
                    <p className="font-display font-extrabold text-sm text-[#073486]">
                      {ord.serviceName} · طلب #{ord.orderNumber}
                    </p>
                    <p className="text-xs text-[#3F5880]">
                      مقدم الخدمة: {ord.acceptedProviderName}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRatingOrder(ord);
                      setRatingValue(5);
                      setRatingComment('');
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-5 rounded-full bg-[#FBBF24] text-[#073486] text-xs font-extrabold cursor-pointer"
                  >
                    <Star className="w-4 h-4 fill-[#073486]" />
                    قيّم الآن
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-3">
            <p className="text-sm font-bold text-[#073486]">تقييماتك السابقة ({myReviews.length})</p>
            {myReviews.length === 0 ? (
              <div className="bg-white border border-[#CDE3FF] rounded-3xl p-8 text-center space-y-2 shadow-sm">
                <Star className="w-10 h-10 text-[#FBBF24] mx-auto" />
                <p className="font-display font-bold text-base text-[#073486]">لا توجد تقييمات مرسلة بعد</p>
                <p className="text-xs text-[#4B6488]">بعد اكتمال أي طلب خدمة يمكنك تقييم الفني وإضافة تعليقك هنا.</p>
              </div>
            ) : (
              myReviews.map((rev) => (
                <div key={rev.id} className="bg-white border border-[#CDE3FF] rounded-2xl p-4 space-y-1.5 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-xs font-bold text-[#073486]">
                      طلب #{rev.orderNumber}
                    </span>
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          className={`w-4 h-4 ${
                            n <= rev.rating ? 'fill-[#FBBF24] text-[#FBBF24]' : 'text-[#D6E7FF]'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  {rev.comment && <p className="text-sm text-[#1F3A60]">{rev.comment}</p>}
                  <p className="text-[11px] text-[#6B84A8]">{formatArabicDate(rev.createdAt)}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ================= ACCOUNT TAB (حسابي) ================= */}
      {activeTab === 'account' && (
        <div className="px-3 sm:px-2 pt-3 max-w-2xl mx-auto space-y-4">
          <div className="bg-white border border-[#CDE3FF] rounded-3xl p-5 sm:p-6 shadow-sm space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="relative shrink-0">
                  <div className="w-16 h-16 rounded-full border-2 border-[#7CC0FF] overflow-hidden bg-gradient-to-br from-[#0A7AF0] to-[#0B8F20] flex items-center justify-center">
                    {userPhotoUrl && !avatarFailed ? (
                      <img
                        src={userPhotoUrl}
                        alt={profile.displayName}
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="font-display font-extrabold text-white text-2xl">
                        {userInitial}
                      </span>
                    )}
                    {avatarBusy && (
                      <div className="absolute inset-0 rounded-full bg-[#07204D]/55 flex items-center justify-center">
                        <Loader2 className="w-5 h-5 text-white animate-spin" />
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={avatarBusy}
                    data-testid="edit-client-avatar-btn"
                    onClick={() => {
                      setAvatarFeedback(null);
                      setAvatarMenuOpen(true);
                    }}
                    aria-label="تعديل الصورة الشخصية"
                    className="absolute bottom-0 left-0 w-7 h-7 rounded-full bg-[#0066E8] text-white border-2 border-white flex items-center justify-center shadow-md hover:brightness-110 active:scale-95 transition cursor-pointer disabled:opacity-60"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div>
                  <h2 className="font-display font-extrabold text-xl text-[#073486]">
                    {profile.displayName}
                  </h2>
                  <p className="text-xs font-bold text-[#0B8F20] mt-0.5">
                    كود المستخدم: <span className="font-mono-tabular">{profile.userCode}</span>
                  </p>
                  <p className="text-xs text-[#4B6488] mt-0.5 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-[#0060DF]" />
                    <span dir="ltr" className="font-mono-tabular font-bold">
                      {toLocalEgyptianDisplay(profile.phone)}
                    </span>
                  </p>
                  <p className="text-xs text-[#4B6488] mt-0.5 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-[#0060DF]" />
                    {coords ? 'الموقع الجغرافي (GPS) مفعّل' : 'يتم تحديد الموقع تلقائياً عبر GPS'}
                  </p>
                </div>
              </div>
            </div>

            {avatarFeedback && (
              <div
                role="status"
                className={`rounded-2xl px-3.5 py-2.5 text-xs font-bold flex items-center justify-between gap-2 ${
                  avatarFeedback.type === 'success'
                    ? 'bg-[#ECFDF3] border border-[#A6E3B9] text-[#11642B]'
                    : 'bg-[#FFF1F2] border border-[#F4B4BB] text-[#9F1239]'
                }`}
              >
                <span>{avatarFeedback.text}</span>
                <button
                  type="button"
                  onClick={() => setAvatarFeedback(null)}
                  className="cursor-pointer shrink-0"
                  aria-label="إغلاق الرسالة"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onTabChange('providers')}
              className="bg-white border border-[#CDE3FF] rounded-2xl p-4 flex items-center justify-between text-right hover:border-[#0060DF] cursor-pointer shadow-sm"
            >
              <span className="flex items-center gap-3 font-display font-bold text-sm text-[#073486]">
                <Wrench className="w-5 h-5 text-[#0060DF]" />
                دليل الفنيين وقطع الغيار
              </span>
              <ChevronLeft className="w-4 h-4 text-[#0060DF]" />
            </button>

            <button
              type="button"
              onClick={() => onTabChange('support')}
              className="bg-white border border-[#CDE3FF] rounded-2xl p-4 flex items-center justify-between text-right hover:border-[#0060DF] cursor-pointer shadow-sm"
            >
              <span className="flex items-center gap-3 font-display font-bold text-sm text-[#073486]">
                <MessageSquare className="w-5 h-5 text-[#0060DF]" />
                الدعم والشكاوى
              </span>
              <ChevronLeft className="w-4 h-4 text-[#0060DF]" />
            </button>

          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[50px] rounded-full bg-[#FFF1F2] border border-[#FECDD3] text-[#BE123C] font-display font-extrabold text-sm flex items-center justify-center gap-2 hover:bg-[#FFE4E6] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            تسجيل الخروج
          </button>
        </div>
      )}

      {/* ================= PROVIDERS & PARTS SHOPS TAB ================= */}
      {activeTab === 'providers' && (
        <div className="px-3 sm:px-2 pt-3 space-y-6">
          <button
            type="button"
            onClick={() => onTabChange('home')}
            className="inline-flex items-center gap-2 text-sm font-extrabold text-[#073486] hover:text-[#0060DF] cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            العودة إلى الرئيسية
          </button>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-extrabold text-[#073486]">مقدمو الخدمة المعتمدون</h2>
            <div className="flex flex-wrap gap-2">
              <select
                value={filterSvc}
                onChange={(e) => setFilterSvc(e.target.value)}
                className="min-h-[42px] px-3.5 rounded-full bg-white border border-[#96C8FF] text-sm font-bold text-[#073486]"
              >
                <option value="">كل التخصصات</option>
                {orderedServices.map((s) => (
                  <option key={s.id} value={s.id}>{s.nameAr}</option>
                ))}
              </select>
            </div>
          </div>

          {filteredProviders.length === 0 ? (
            <div className="bg-white border border-[#CDE3FF] rounded-3xl p-8 text-center text-sm text-[#4B6488]">
              لا يوجد مقدمو خدمة معتمدون مطابقون حالياً. يمكنك إرسال طلبك مباشرة من الرئيسية ليظهر للفنيين المسجلين في التخصص المطلوب.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredProviders.map((prov) => {
                const avg = prov.ratingCount > 0 ? (prov.ratingSum / prov.ratingCount).toFixed(1) : 'جديد';
                const distKm =
                  coords &&
                  isInsideEgypt(coords.lat, coords.lng) &&
                  isInsideEgypt(prov.latitude, prov.longitude)
                    ? calculateDistanceKm(
                        coords.lat,
                        coords.lng,
                        prov.latitude as number,
                        prov.longitude as number,
                      )
                    : null;
                return (
                  <div key={prov.uid} className="bg-white border border-[#CDE3FF] rounded-2xl p-4 flex flex-col justify-between gap-3 shadow-sm">
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <h3 className="font-display font-extrabold text-base text-[#073486]">{prov.displayName}</h3>
                        <span className="font-mono-tabular text-xs font-bold text-[#0B8F20]">#{prov.userCode}</span>
                      </div>
                      <p className="text-xs font-bold text-[#0060DF]">
                        {prov.specialtyName} · {prov.isAvailable ? 'متاح الآن' : 'مشغول'} · ★ {avg}
                      </p>
                      <p className="text-xs text-[#4B6488] mt-1 inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#0060DF]" />
                        {distKm !== null
                          ? `يبعد ${formatDistanceKmAr(distKm)}`
                          : 'داخل نطاق مصر (فعّل GPS لعرض المسافة)'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setServiceId(prov.specialtyId);
                        onTabChange('new_order');
                      }}
                      className="w-full min-h-[40px] rounded-full bg-[#EAF3FF] text-[#073486] text-xs font-extrabold hover:bg-[#D7ECFF] cursor-pointer"
                    >
                      طلب {prov.specialtyName}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-3">
            <h3 className="font-display text-xl font-extrabold text-[#073486] flex items-center gap-2">
              <Store className="w-5 h-5 text-[#0B8F20]" />
              محلات قطع الغيار المعتمدة
            </h3>
            {partsShops.length === 0 ? (
              <p className="text-sm text-[#4B6488]">لا توجد محلات قطع غيار مسجلة ومعتمدة حالياً.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {partsShops.map((shop) => (
                  <div key={shop.uid} className="bg-white border border-[#CDE3FF] rounded-2xl p-4 shadow-sm">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <h4 className="font-display font-bold text-base text-[#073486]">{shop.shopName}</h4>
                      <span className="font-mono-tabular text-xs text-[#0B8F20]">#{shop.userCode}</span>
                    </div>
                    <p className="text-xs text-[#0060DF] font-bold">{shop.specialtyName} · {shop.isOpen ? 'مفتوح' : 'مغلق'}</p>
                    {shop.businessPhone && (
                      <a
                        href={`tel:${toLocalEgyptianDisplay(shop.businessPhone)}`}
                        dir="ltr"
                        className="inline-block mt-2 text-xs font-mono-tabular font-bold text-[#073486] underline"
                      >
                        {toLocalEgyptianDisplay(shop.businessPhone)}
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= SUPPORT / COMPLAINTS TAB ================= */}
      {activeTab === 'support' && (
        <div className="px-3 sm:px-2 pt-3 space-y-5">
          <button
            type="button"
            onClick={() => onTabChange('account')}
            className="inline-flex items-center gap-2 text-sm font-extrabold text-[#073486] hover:text-[#0060DF] cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            العودة إلى حسابي
          </button>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 bg-white border border-[#CDE3FF] rounded-3xl p-5 shadow-sm">
              <h2 className="font-display text-lg font-extrabold text-[#073486] mb-3.5 flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-[#0060DF]" />
                التواصل مع الإدارة أو تقديم شكوى
              </h2>
              <form onSubmit={handleCreateTicket} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-1 p-1 bg-[#EAF3FF] rounded-full">
                  <button
                    type="button"
                    onClick={() => setTicketType('client_contact')}
                    className={`min-h-[38px] rounded-full text-xs font-bold cursor-pointer ${
                      ticketType === 'client_contact' ? 'bg-[#0060DF] text-white' : 'text-[#073486]'
                    }`}
                  >
                    تواصل مع الإدارة
                  </button>
                  <button
                    type="button"
                    onClick={() => setTicketType('client_complaint')}
                    className={`min-h-[38px] rounded-full text-xs font-bold cursor-pointer ${
                      ticketType === 'client_complaint' ? 'bg-[#0060DF] text-white' : 'text-[#073486]'
                    }`}
                  >
                    تقديم شكوى
                  </button>
                </div>
                {ticketType === 'client_complaint' && orders.length > 0 && (
                  <select
                    value={ticketOrderId}
                    onChange={(e) => setTicketOrderId(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F4F9FF] border border-[#96C8FF] text-sm"
                  >
                    <option value="">ربط بطلب معين (اختياري)</option>
                    {orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        طلب #{o.orderNumber} – {o.serviceName}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  required
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  placeholder="عنوان الرسالة"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-[#F4F9FF] border border-[#96C8FF] text-sm"
                />
                <textarea
                  rows={4}
                  required
                  value={ticketMessage}
                  onChange={(e) => setTicketMessage(e.target.value)}
                  placeholder="اكتب التفاصيل بوضوح..."
                  className="w-full px-4 py-3 rounded-2xl bg-[#F4F9FF] border border-[#96C8FF] text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] rounded-full bg-[#0060DF] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'جاري الإرسال...' : 'إرسال للإدارة'}
                </button>
              </form>
            </div>

            <div className="lg:col-span-7 space-y-3">
              <h3 className="font-display text-base font-extrabold text-[#073486]">رسائلي وشكاوى سابقة</h3>
              {tickets.length === 0 ? (
                <div className="bg-white border border-[#CDE3FF] rounded-3xl p-8 text-center text-sm text-[#4B6488]">
                  لا توجد رسائل أو شكاوى مرسلة بعد.
                </div>
              ) : (
                tickets.map((t) => (
                  <div key={t.id} className="bg-white border border-[#CDE3FF] rounded-2xl p-4 space-y-1.5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-display font-bold text-sm text-[#073486]">{t.subject}</p>
                      <span className="text-[11px] font-bold text-[#0060DF]">
                        {TICKET_TYPE_LABELS_AR[t.type]} · {TICKET_STATUS_LABELS_AR[t.status]}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[#3F5880]">{t.message}</p>
                    {t.adminReply && (
                      <div className="mt-2 p-3 rounded-xl bg-[#ECFDF3] border border-[#A6E3B9] text-xs text-[#11642B]">
                        <p className="font-bold mb-0.5">رد الإدارة:</p>
                        <p>{t.adminReply}</p>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Rating Modal */}
      {ratingOrder && (
        <div className="fixed inset-0 z-50 bg-[#07204D]/50 backdrop-blur-sm flex items-center justify-center p-5">
          <div className="bg-white border-2 border-[#96C8FF] rounded-3xl p-6 max-w-md w-full shadow-2xl">
            <h3 className="font-display text-xl font-extrabold text-[#073486] mb-1">
              تقييم {ratingOrder.acceptedProviderName}
            </h3>
            <p className="text-xs text-[#4B6488] mb-4">طلب #{ratingOrder.orderNumber} – {ratingOrder.serviceName}</p>
            <form onSubmit={handleSubmitReview} className="space-y-4">
              <div className="flex items-center justify-center gap-2 py-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRatingValue(star)}
                    className="p-2 cursor-pointer"
                    aria-label={`${star} نجوم`}
                  >
                    <Star
                      className={`w-8 h-8 ${
                        star <= ratingValue ? 'fill-[#FBBF24] text-[#FBBF24]' : 'text-[#DCEBFF]'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
                placeholder="اكتب تعليقك عن جودة الخدمة والموعد (اختياري)..."
                className="w-full px-4 py-3 rounded-2xl bg-[#F4F9FF] border border-[#96C8FF] text-sm"
              />
              <div className="flex gap-2.5">
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 min-h-[46px] rounded-full bg-[#0060DF] text-white text-sm font-bold cursor-pointer"
                >
                  حفظ التقييم
                </button>
                <button
                  type="button"
                  onClick={() => setRatingOrder(null)}
                  className="min-h-[46px] px-5 rounded-full bg-[#EAF3FF] text-[#073486] text-sm font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Hidden Client Profile Photo Inputs (triggered only after permission prompt) */}
      <input
        ref={avatarCameraInputRef}
        type="file"
        accept="image/*"
        capture="user"
        className="hidden"
        onChange={(e) => void handleAvatarFileChange(e)}
      />
      <input
        ref={avatarGalleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleAvatarFileChange(e)}
      />

      {/* Profile Photo Action Sheet Modal */}
      {avatarMenuOpen && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 bg-[#07204D]/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !avatarBusy && setAvatarMenuOpen(false)}
        >
          <div
            data-testid="client-avatar-modal"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm bg-white border-2 border-[#7FB9FF] rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-extrabold text-base text-[#073486]">
                الصورة الشخصية
              </h3>
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => setAvatarMenuOpen(false)}
                aria-label="إغلاق"
                className="p-1 text-[#5C7AA3] hover:text-[#073486] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {avatarFeedback?.type === 'error' && (
              <div className="rounded-2xl px-3 py-2 bg-[#FFF1F2] border border-[#F4B4BB] text-[#9F1239] text-xs font-bold">
                {avatarFeedback.text}
              </div>
            )}

            <button
              type="button"
              disabled={avatarBusy}
              data-testid="avatar-action-camera"
              onClick={() => {
                setAvatarMenuOpen(false);
                setPermissionPrompt({
                  kind: 'camera',
                  action: () => avatarCameraInputRef.current?.click(),
                });
              }}
              className="w-full min-h-[48px] px-4 rounded-2xl bg-[#F4F9FF] border border-[#96C8FF] hover:bg-[#EAF3FF] text-[#073486] text-sm font-bold flex items-center gap-3 cursor-pointer disabled:opacity-60"
            >
              <Camera className="w-5 h-5 text-[#0060DF] shrink-0" />
              تصوير صورة جديدة بالكاميرا
            </button>

            <button
              type="button"
              disabled={avatarBusy}
              data-testid="avatar-action-gallery"
              onClick={() => {
                setAvatarMenuOpen(false);
                setPermissionPrompt({
                  kind: 'files',
                  action: () => avatarGalleryInputRef.current?.click(),
                });
              }}
              className="w-full min-h-[48px] px-4 rounded-2xl bg-[#F4F9FF] border border-[#96C8FF] hover:bg-[#EAF3FF] text-[#073486] text-sm font-bold flex items-center gap-3 cursor-pointer disabled:opacity-60"
            >
              <ImagePlus className="w-5 h-5 text-[#0060DF] shrink-0" />
              اختيار صورة من معرض الصور
            </button>

            {userPhotoUrl && (
              <button
                type="button"
                disabled={avatarBusy}
                data-testid="avatar-action-delete"
                onClick={() => void handleDeleteAvatar()}
                className="w-full min-h-[48px] px-4 rounded-2xl bg-[#FFF1F2] border border-[#F4B4BB] hover:bg-[#FFE4E6] text-[#9F1239] text-sm font-bold flex items-center gap-3 cursor-pointer disabled:opacity-60"
              >
                {avatarBusy ? (
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                ) : (
                  <Trash2 className="w-5 h-5 shrink-0" />
                )}
                حذف الصورة الحالية
              </button>
            )}

            <button
              type="button"
              disabled={avatarBusy}
              onClick={() => setAvatarMenuOpen(false)}
              className="w-full min-h-[44px] rounded-full bg-[#EAF3FF] text-[#073486] text-sm font-bold cursor-pointer disabled:opacity-60"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* On-Demand Permission Rationale & Settings Guidance Modals */}
      <PermissionPromptModal
        kind={permissionPrompt?.kind ?? null}
        onConfirm={() => {
          const action = permissionPrompt?.action;
          setPermissionPrompt(null);
          action?.();
        }}
        onCancel={() => setPermissionPrompt(null)}
      />
      <PermissionDeniedModal
        kind={permissionDenied}
        onClose={() => setPermissionDenied(null)}
        onRetry={
          permissionDenied === 'location'
            ? () => {
                setPermissionDenied(null);
                executeCaptureGps();
              }
            : undefined
        }
      />

      {/* Nearby Available Providers Modal (Opened when clicking a LIT service) */}
      {nearbyModalService && (() => {
        const list = nearbyProvidersByService.get(nearbyModalService.id) || [];
        const modalImg =
          (nearbyModalService.imageUrl &&
            !(
              nearbyModalService.imageUrl.startsWith('/assets/services/') &&
              (nearbyModalService.imageUrl.endsWith('.png') ||
                nearbyModalService.imageUrl.endsWith('.svg'))
            )
            ? nearbyModalService.imageUrl
            : CORE_SERVICE_PHOTOS[nearbyModalService.id] || nearbyModalService.imageUrl) || '';

        return (
          <div
            data-testid="nearby-providers-modal"
            className="fixed inset-0 z-50 bg-[#051B42]/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setNearbyModalService(null)}
          >
            <div
              className="w-full max-w-lg max-h-[85vh] bg-white rounded-t-[28px] sm:rounded-[28px] border-2 border-[#4BA3FF] shadow-2xl overflow-hidden flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="bg-gradient-to-l from-[#0050C8] via-[#0B73ED] to-[#0057D6] p-4 flex items-center gap-3 text-white">
                {modalImg ? (
                  <img
                    src={modalImg}
                    alt={nearbyModalService.nameAr}
                    className="w-16 h-11 rounded-xl object-cover object-top border border-white/70 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                    <Wrench className="w-5 h-5" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <h3 className="font-display font-extrabold text-base sm:text-lg leading-tight truncate">
                    {nearbyModalService.nameAr}
                  </h3>
                  <p className="text-[11.5px] font-bold text-[#FFEA7A]">
                    {list.length} مقدم خدمة متاح بالقرب منك (ضمن {SERVICE_RADIUS_KM} كم)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNearbyModalService(null)}
                  className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center cursor-pointer shrink-0"
                  aria-label="إغلاق"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Providers sorted nearest first */}
              <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[#F4F9FF]">
                {list.map(({ provider: p, distanceKm }) => {
                  const avgRating =
                    p.ratingCount > 0 ? (p.ratingSum / p.ratingCount).toFixed(1) : 'جديد';
                  return (
                    <div
                      key={p.uid}
                      className="bg-white border border-[#B5D4FF] rounded-2xl p-3.5 shadow-sm flex flex-col gap-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="font-display font-extrabold text-sm text-[#073486] truncate">
                              {p.displayName}
                            </p>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECFDF3] border border-[#86EFAC] text-[#0E5E1D] text-[10px] font-extrabold">
                              متاح الآن
                            </span>
                          </div>
                          {p.workplace && (
                            <p className="text-[11.5px] text-[#4B6488] mt-0.5 truncate">
                              {p.workplace}
                            </p>
                          )}
                        </div>

                        <div className="shrink-0 text-left">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E8F2FF] border border-[#96C8FF] text-[#0052C8] text-[11px] font-extrabold">
                            <MapPin className="w-3 h-3" />
                            {formatDistanceKmAr(distanceKm)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#EDF4FF]">
                        <div className="flex items-center gap-3 text-[11.5px] font-bold text-[#3F5880]">
                          <span className="inline-flex items-center gap-1">
                            <Star className="w-3.5 h-3.5 fill-[#FBBF24] text-[#FBBF24]" />
                            {avgRating}
                          </span>
                          <span>كود #{p.userCode}</span>
                          <span>{p.completedOrders} طلب مكتمل</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleStartOrderForService(nearbyModalService)}
                          className="min-h-[34px] px-4 rounded-full bg-gradient-to-l from-[#0052C8] to-[#0B73ED] text-white text-xs font-extrabold hover:brightness-105 cursor-pointer shrink-0"
                        >
                          اطلب الآن
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Footer */}
              <div className="p-3 bg-white border-t border-[#DCEBFF] flex gap-2">
                <button
                  type="button"
                  onClick={() => handleStartOrderForService(nearbyModalService)}
                  className="flex-1 min-h-[46px] rounded-full bg-gradient-to-l from-[#0052C8] to-[#0B73ED] text-white font-display font-extrabold text-sm cursor-pointer shadow-md"
                >
                  إرسال طلب في تخصص {nearbyModalService.nameAr}
                </button>
                <button
                  type="button"
                  onClick={() => setNearbyModalService(null)}
                  className="min-h-[46px] px-4 rounded-full bg-[#EEF4FF] text-[#073486] font-extrabold text-sm cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Unavailable Service Message Modal (Exact required copy when clicking a DIMMED service) */}
      {unavailableService && (
        <div
          data-testid="unavailable-service-modal"
          className="fixed inset-0 z-50 bg-[#051B42]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setUnavailableService(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-[26px] border-2 border-[#CBD5E1] p-5 text-center space-y-3.5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-16 h-16 mx-auto rounded-full bg-[#F1F5F9] border border-[#CBD5E1] flex items-center justify-center">
              <MapPin className="w-8 h-8 text-[#64748B]" />
            </div>
            <div className="space-y-1.5">
              <p className="font-display font-extrabold text-base text-[#073486]">
                {unavailableService.nameAr}
              </p>
              <p className="font-display font-bold text-sm text-[#334155] leading-relaxed">
                لا يوجد مقدم خدمة متاح بالقرب منك حالياً.
              </p>
              {!coords && (
                <p className="text-[11.5px] text-[#64748B]">
                  يرجى تفعيل الموقع الجغرافي ليتم البحث عن أقرب مقدم خدمة ضمن نطاق {SERVICE_DIAMETER_KM} كم.
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2 pt-1">
              {!coords && (
                <button
                  type="button"
                  onClick={() => {
                    setUnavailableService(null);
                    handleCaptureGps();
                  }}
                  className="w-full min-h-[44px] rounded-full bg-gradient-to-l from-[#0052C8] to-[#0B73ED] text-white font-display font-extrabold text-sm cursor-pointer"
                >
                  تفعيل الموقع الجغرافي الآن
                </button>
              )}
              <button
                type="button"
                onClick={() => setUnavailableService(null)}
                className="w-full min-h-[42px] rounded-full bg-[#EEF1F5] text-[#334155] font-display font-extrabold text-sm cursor-pointer hover:bg-[#E2E8F0]"
              >
                حسناً
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
