import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  BarChart3,
  Bell,
  CheckCircle2,
  ClipboardList,
  Clock,
  Megaphone,
  MessageSquare,
  Pencil,
  Plus,
  Receipt,
  Send,
  Settings,
  Shield,
  ShieldBan,
  Star,
  Store,
  Trash2,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  adminBroadcastNotifications,
  adminCreateFeeRecordForOrder,
  adminDeleteAd,
  adminDeleteNotification,
  adminDeleteOrder,
  adminDeleteReview,
  adminDeleteService,
  adminDeleteUserRecord,
  adminReplyTicket,
  adminSeedInitialPlatform,
  adminSendNotification,
  adminSetAdminAccess,
  adminSetPartsShopStatus,
  adminSetProviderStatus,
  adminSetUserAccountStatus,
  adminUpdateFeeStatus,
  adminUpdateOrderStatus,
  adminUpdatePlatformSettings,
  adminUpdateUserAccount,
  adminUpsertAd,
  adminUpsertService,
  uploadAdImage,
  uploadServiceImage,
} from '../lib/db';
import { ADMIN_EMAIL, auth, db, formatFirestoreErrorAr } from '../lib/firebase';
import { EGYPT_PHONE_ERROR, normalizeEgyptianMobile, toLocalEgyptianDisplay } from '../lib/phone';
import { CodeSearchBox } from './CodeSearchBox';
import {
  ACCOUNT_STATUS_LABELS_AR,
  formatArabicDate,
  getAdminOrderStatusLabel,
  PROVIDER_STATUS_LABELS_AR,
  ROLE_LABELS_AR,
  TICKET_STATUS_LABELS_AR,
  type AccountStatus,
  type AdminRecord,
  type Advertisement,
  type AppNotification,
  type OrderResponse,
  type PartsShop,
  type PlatformSettings,
  type ProviderFee,
  type ProviderProfile,
  type Review,
  type ServiceCategory,
  type ServiceOrder,
  type SupportTicket,
  type TicketStatus,
  type UserProfile,
} from '../types';

type AdminSection =
  | 'new_orders'
  | 'new_clients'
  | 'client_contacts'
  | 'completed_orders'
  | 'in_progress_orders'
  | 'new_providers'
  | 'all_providers'
  | 'client_complaints'
  | 'provider_complaints'
  | 'parts_shops'
  | 'reviews'
  | 'notifications'
  | 'services'
  | 'ads'
  | 'admins'
  | 'fees_settings'
  | 'reports';

const NAV_ITEMS: { key: AdminSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'new_orders', label: 'الطلبات الجديدة', icon: ClipboardList },
  { key: 'in_progress_orders', label: 'الطلبات قيد التنفيذ', icon: Clock },
  { key: 'completed_orders', label: 'الطلبات المكتملة', icon: CheckCircle2 },
  { key: 'new_clients', label: 'العملاء الجدد', icon: Users },
  { key: 'client_contacts', label: 'العملاء الراغبون في التواصل', icon: MessageSquare },
  { key: 'new_providers', label: 'مقدمو الخدمة الجدد', icon: UserCheck },
  { key: 'all_providers', label: 'جميع مقدمي الخدمة', icon: Wrench },
  { key: 'client_complaints', label: 'شكاوى العملاء', icon: AlertCircle },
  { key: 'provider_complaints', label: 'شكاوى مقدمي الخدمة', icon: ShieldBan },
  { key: 'parts_shops', label: 'محلات قطع الغيار', icon: Store },
  { key: 'ads', label: 'إدارة الإعلانات', icon: Megaphone },
  { key: 'reviews', label: 'إدارة التقييمات', icon: Star },
  { key: 'notifications', label: 'إدارة الإشعارات', icon: Bell },
  { key: 'services', label: 'إدارة الخدمات', icon: Settings },
  { key: 'admins', label: 'صلاحيات الإدارة', icon: Shield },
  { key: 'fees_settings', label: 'الرسوم والإيرادات', icon: Receipt },
  { key: 'reports', label: 'التقارير والإحصائيات', icon: BarChart3 },
];

const formatAdminLocation = (gov: string, city: string, district: string): string => {
  if (city === 'GPS' || district === 'GPS') {
    return `${gov || 'مصر'} · موقع محدد عبر GPS`;
  }
  return `${gov} – ${city} – ${district}`;
};

export const AdminDashboard: React.FC<{ isSuperAdmin?: boolean }> = ({ isSuperAdmin = true }) => {
  const [section, setSection] = useState<AdminSection>('new_orders');
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [providers, setProviders] = useState<ProviderProfile[]>([]);
  const [partsShops, setPartsShops] = useState<PartsShop[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [services, setServices] = useState<ServiceCategory[]>([]);
  const [fees, setFees] = useState<ProviderFee[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [ads, setAds] = useState<Advertisement[]>([]);
  const [adminRecords, setAdminRecords] = useState<AdminRecord[]>([]);
  const [settings, setSettings] = useState<PlatformSettings>({
    providerFeeEgp: 10,
    currency: 'EGP',
    allowNewRegistrations: true,
    supportPhone: '',
  });

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Service Form
  const [svcId, setSvcId] = useState('');
  const [svcNameAr, setSvcNameAr] = useState('');
  const [svcDescAr, setSvcDescAr] = useState('');
  const [svcImageUrl, setSvcImageUrl] = useState('');
  const [svcImageFile, setSvcImageFile] = useState<File | null>(null);
  const [svcSort, setSvcSort] = useState(1);
  const [editingSvcId, setEditingSvcId] = useState<string | null>(null);

  // Advertisement Form
  const [editingAdId, setEditingAdId] = useState<string | null>(null);
  const [adTitle, setAdTitle] = useState('');
  const [adSubtitle, setAdSubtitle] = useState('');
  const [adCtaText, setAdCtaText] = useState('');
  const [adImageUrl, setAdImageUrl] = useState('');
  const [adImageFile, setAdImageFile] = useState<File | null>(null);
  const [adLinkUrl, setAdLinkUrl] = useState('');
  const [adSort, setAdSort] = useState(1);
  const [adDurationSec, setAdDurationSec] = useState(4);
  const [adIsActive, setAdIsActive] = useState(true);

  // Fee settings form
  const [feeInput, setFeeInput] = useState('10');
  const [supportPhoneInput, setSupportPhoneInput] = useState('');
  const [allowRegInput, setAllowRegInput] = useState(true);

  // Ticket reply state
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Notifications composer state
  const [notifTarget, setNotifTarget] = useState<'single' | 'all_clients' | 'all_providers'>('single');
  const [notifUserCode, setNotifUserCode] = useState('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');

  // Admin grant input (by user code or phone)
  const [promoteQuery, setPromoteQuery] = useState('');

  // Confirm delete modal
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<UserProfile | null>(null);

  // Edit user modal
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editStatus, setEditStatus] = useState<AccountStatus>('active');
  const [editGov, setEditGov] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editDistrict, setEditDistrict] = useState('');

  // Live order monitoring modal (oversight + emergency admin status/delete controls)
  const [selectedOrder, setSelectedOrder] = useState<ServiceOrder | null>(null);
  const [selectedOrderResponses, setSelectedOrderResponses] = useState<OrderResponse[]>([]);

  // Provider review notes (used when requesting info, rejecting, or suspending)
  const [providerNoteDrafts, setProviderNoteDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    const u1 = onSnapshot(
      query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(120)),
      (snap) => setOrders(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ServiceOrder, 'id'>) }))),
      (e) => console.warn('Admin orders listener:', e),
    );
    const u2 = onSnapshot(
      query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(120)),
      (snap) => setUsers(snap.docs.map((d) => d.data() as UserProfile)),
      (e) => console.warn('Admin users listener:', e),
    );
    const u3 = onSnapshot(
      query(collection(db, 'providers'), orderBy('createdAt', 'desc'), limit(120)),
      (snap) => setProviders(snap.docs.map((d) => d.data() as ProviderProfile)),
      (e) => console.warn('Admin providers listener:', e),
    );
    const u4 = onSnapshot(
      query(collection(db, 'partsShops'), orderBy('createdAt', 'desc'), limit(80)),
      (snap) => setPartsShops(snap.docs.map((d) => d.data() as PartsShop)),
      (e) => console.warn('Admin shops listener:', e),
    );
    const u5 = onSnapshot(
      query(collection(db, 'tickets'), orderBy('createdAt', 'desc'), limit(120)),
      (snap) => setTickets(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicket, 'id'>) }))),
      (e) => console.warn('Admin tickets listener:', e),
    );
    const u6 = onSnapshot(
      query(collection(db, 'services'), limit(120)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ServiceCategory, 'id'>) }))
          .sort((a, b) => a.sortOrder - b.sortOrder);
        setServices(list);
      },
      (e) => console.warn('Admin services listener:', e),
    );
    const u7 = onSnapshot(
      query(collection(db, 'providerFees'), orderBy('createdAt', 'desc'), limit(120)),
      (snap) => setFees(snap.docs.map((d) => d.data() as ProviderFee)),
      (e) => console.warn('Admin fees listener:', e),
    );
    const u8 = onSnapshot(
      doc(db, 'settings', 'platform'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as PlatformSettings;
          setSettings(data);
          setFeeInput(String(data.providerFeeEgp ?? 10));
          setSupportPhoneInput(toLocalEgyptianDisplay(data.supportPhone ?? ''));
          setAllowRegInput(Boolean(data.allowNewRegistrations ?? true));
        }
      },
      (e) => console.warn('Admin settings listener:', e),
    );
    const u9 = onSnapshot(
      query(collection(db, 'reviews'), orderBy('createdAt', 'desc'), limit(120)),
      (snap) => setReviews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) }))),
      (e) => console.warn('Admin reviews listener:', e),
    );
    const u10 = onSnapshot(
      query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(120)),
      (snap) => setNotifications(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }))),
      (e) => console.warn('Admin notifications listener:', e),
    );
    const u11 = onSnapshot(
      query(collection(db, 'admins'), limit(50)),
      (snap) =>
        setAdminRecords(
          snap.docs.map((d) => {
            const data = d.data() as { uid?: string; email?: string; role?: 'super_admin' | 'admin' };
            return { uid: data.uid || d.id, email: data.email, role: data.role };
          }),
        ),
      (e) => console.warn('Admin list listener:', e),
    );
    const u12 = onSnapshot(
      query(collection(db, 'advertisements'), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Advertisement, 'id'>) }))
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        setAds(list);
      },
      (e) => console.warn('Admin ads listener:', e),
    );

    return () => {
      u1(); u2(); u3(); u4(); u5(); u6(); u7(); u8(); u9(); u10(); u11(); u12();
    };
  }, []);

  useEffect(() => {
    if (!selectedOrder) {
      setSelectedOrderResponses([]);
      return;
    }
    const q = query(collection(db, 'orders', selectedOrder.id, 'responses'), limit(100));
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
        setSelectedOrderResponses(list);
      },
      () => setSelectedOrderResponses([]),
    );
  }, [selectedOrder?.id]);

  const userById = useMemo(() => {
    const map = new Map<string, UserProfile>();
    users.forEach((u) => map.set(u.uid, u));
    return map;
  }, [users]);

  const newOrders = useMemo(() => orders.filter((o) => o.status === 'new'), [orders]);
  const inProgressOrders = useMemo(
    () => orders.filter((o) => ['provider_accepted', 'accepted', 'on_the_way', 'arrived', 'in_progress'].includes(o.status)),
    [orders],
  );
  const completedOrders = useMemo(() => orders.filter((o) => o.status === 'completed'), [orders]);
  const newClients = useMemo(() => users.filter((u) => u.primaryRole === 'client'), [users]);
  const newProviders = useMemo(
    () => providers.filter((p) => p.status === 'pending' || p.status === 'needs_info'),
    [providers],
  );
  const clientContacts = useMemo(() => tickets.filter((t) => t.type === 'client_contact'), [tickets]);
  const clientComplaints = useMemo(() => tickets.filter((t) => t.type === 'client_complaint'), [tickets]);
  const providerComplaints = useMemo(
    () => tickets.filter((t) => t.type === 'provider_complaint' || t.type === 'provider_contact'),
    [tickets],
  );

  const countForSection = (key: AdminSection): number | null => {
    switch (key) {
      case 'new_orders': return newOrders.length;
      case 'in_progress_orders': return inProgressOrders.length;
      case 'completed_orders': return completedOrders.length;
      case 'new_clients': return newClients.length;
      case 'client_contacts': return clientContacts.length;
      case 'new_providers': return newProviders.length;
      case 'all_providers': return providers.length;
      case 'client_complaints': return clientComplaints.length;
      case 'provider_complaints': return providerComplaints.length;
      case 'parts_shops': return partsShops.length;
      case 'ads': return ads.length;
      case 'reviews': return reviews.length;
      case 'notifications': return notifications.length;
      case 'services': return services.length;
      case 'admins': return adminRecords.length;
      default: return null;
    }
  };

  const resetAdForm = () => {
    setEditingAdId(null);
    setAdTitle('');
    setAdSubtitle('');
    setAdCtaText('');
    setAdImageUrl('');
    setAdImageFile(null);
    setAdLinkUrl('');
    setAdSort(ads.length + 1);
    setAdDurationSec(4);
    setAdIsActive(true);
  };

  const handleSaveAd = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      let finalImgUrl = adImageUrl.trim();
      if (adImageFile) {
        finalImgUrl = await uploadAdImage(editingAdId || `ad_${Date.now()}`, adImageFile);
      }
      await adminUpsertAd(editingAdId, {
        title: adTitle,
        subtitle: adSubtitle,
        ctaText: adCtaText,
        imageUrl: finalImgUrl,
        linkUrl: adLinkUrl,
        sortOrder: Number(adSort) || 1,
        durationSec: Number(adDurationSec) || 4,
        isActive: adIsActive,
      });
      setNotice(editingAdId ? 'تم تحديث الإعلان بنجاح.' : 'تمت إضافة الإعلان الجديد وسيظهر تلقائياً في الشاشة الرئيسية للعميل.');
      resetAdForm();
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const chartData = useMemo(() => {
    return [
      { name: 'جديدة', count: newOrders.length },
      { name: 'قيد التنفيذ', count: inProgressOrders.length },
      { name: 'مكتملة', count: completedOrders.length },
      { name: 'ملغية', count: orders.filter((o) => o.status === 'cancelled').length },
    ];
  }, [newOrders.length, inProgressOrders.length, completedOrders.length, orders]);

  const totalRevenueDue = fees.filter((f) => f.status === 'due').reduce((s, f) => s + f.amountEgp, 0);
  const totalRevenuePaid = fees.filter((f) => f.status === 'paid').reduce((s, f) => s + f.amountEgp, 0);

  const runAction = async (fn: () => Promise<void>, successMsg?: string) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      if (successMsg) setNotice(successMsg);
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSeed = async () => {
    await runAction(
      () => adminSeedInitialPlatform(),
      'تم تهيئة جميع الخدمات الـ 50 وإعدادات المنصة في قاعدة البيانات بنجاح.',
    );
  };

  const handleSendAdminNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!notifTitle.trim() || !notifBody.trim()) {
      setError('يرجى إدخال عنوان ونص الإشعار.');
      return;
    }
    setBusy(true);
    try {
      if (notifTarget === 'single') {
        const cleanQuery = notifUserCode.trim().replace(/\s+/g, '');
        const target = users.find(
          (u) =>
            String(u.userCode) === cleanQuery ||
            toLocalEgyptianDisplay(u.phone) === cleanQuery ||
            u.phone === cleanQuery ||
            u.uid === cleanQuery,
        );
        if (!target) {
          setError('لم يتم العثور على مستخدم بهذا الكود أو رقم الهاتف.');
          setBusy(false);
          return;
        }
        await adminSendNotification({
          recipientId: target.uid,
          title: notifTitle,
          body: notifBody,
        });
        setNotice(`تم إرسال الإشعار إلى ${target.displayName} (كود ${target.userCode}).`);
      } else if (notifTarget === 'all_clients') {
        const ids = users.filter((u) => u.primaryRole === 'client' && u.accountStatus === 'active').map((u) => u.uid);
        const count = await adminBroadcastNotifications({ recipientIds: ids, title: notifTitle, body: notifBody });
        setNotice(`تم إرسال الإشعار إلى ${count} عميل.`);
      } else {
        const ids = providers.filter((p) => p.status === 'approved').map((p) => p.uid);
        const count = await adminBroadcastNotifications({ recipientIds: ids, title: notifTitle, body: notifBody });
        setNotice(`تم إرسال الإشعار إلى ${count} مقدم خدمة معتمد.`);
      }
      setNotifTitle('');
      setNotifBody('');
      setNotifUserCode('');
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGrantAdminByQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const q = promoteQuery.trim().replace(/\s+/g, '');
    if (!q) {
      setError('أدخل كود المستخدم أو رقم الهاتف المسجل.');
      return;
    }
    const target = users.find(
      (u) =>
        String(u.userCode) === q ||
        toLocalEgyptianDisplay(u.phone) === q ||
        u.phone === q ||
        (u.email && u.email.toLowerCase() === q.toLowerCase()),
    );
    if (!target) {
      setError('لم يتم العثور على هذا الحساب في قاعدة البيانات. يجب أن يسجل الحساب أولاً في التطبيق أو Firebase Auth.');
      return;
    }
    await runAction(
      () => adminSetAdminAccess(target, true),
      `تم منح صلاحية الإدارة للحساب ${target.displayName} (كود ${target.userCode}).`,
    );
    setPromoteQuery('');
  };

  const openEditUser = (u: UserProfile) => {
    setEditingUser(u);
    setEditName(u.displayName);
    setEditPhone(toLocalEgyptianDisplay(u.phone));
    setEditStatus(u.accountStatus);
    setEditGov(u.governorate);
    setEditCity(u.city);
    setEditDistrict(u.district);
  };

  const handleSaveEditedUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    await runAction(
      () =>
        adminUpdateUserAccount(editingUser, {
          displayName: editName,
          phone: editPhone,
          accountStatus: editStatus,
          governorate: editGov,
          city: editCity,
          district: editDistrict,
        }),
      `تم تحديث بيانات حساب ${editName.trim()} بنجاح.`,
    );
    setEditingUser(null);
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const targetId = editingSvcId || svcId;
      let finalImageUrl = svcImageUrl.trim();
      if (svcImageFile) {
        finalImageUrl = await uploadServiceImage(targetId, svcImageFile);
      }
      const existingSvc = editingSvcId ? services.find((s) => s.id === editingSvcId) : undefined;
      await adminUpsertService(
        targetId,
        {
          nameAr: svcNameAr.trim(),
          descriptionAr: svcDescAr.trim(),
          iconKey: existingSvc?.iconKey || 'wrench',
          imageUrl: finalImageUrl,
          isActive: existingSvc ? existingSvc.isActive : true,
          sortOrder: Number(svcSort) || 1,
        },
        !editingSvcId,
      );
      setSvcId('');
      setSvcNameAr('');
      setSvcDescAr('');
      setSvcImageUrl('');
      setSvcImageFile(null);
      setSvcSort(services.length + 1);
      setEditingSvcId(null);
      setNotice(editingSvcId ? 'تم تعديل الخدمة بنجاح.' : 'تمت إضافة الخدمة الجديدة بنجاح.');
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const numFee = Number(feeInput);
    if (!Number.isFinite(numFee) || numFee < 0) {
      setError('أدخل قيمة رسوم صحيحة.');
      return;
    }
    let normalizedSupport = '';
    if (supportPhoneInput.trim()) {
      const validPhone = normalizeEgyptianMobile(supportPhoneInput);
      if (!validPhone) {
        setError(EGYPT_PHONE_ERROR);
        return;
      }
      normalizedSupport = validPhone;
    }
    setBusy(true);
    setError('');
    try {
      await adminUpdatePlatformSettings({
        providerFeeEgp: numFee,
        currency: 'EGP',
        allowNewRegistrations: allowRegInput,
        supportPhone: normalizedSupport,
      });
      setNotice('تم حفظ إعدادات الرسوم والمنصة بنجاح.');
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReplyTicket = async (t: SupportTicket, status: TicketStatus) => {
    setBusy(true);
    setError('');
    try {
      await adminReplyTicket(t.id, status, replyDrafts[t.id] ?? t.adminReply ?? '');
      setNotice('تم تحديث حالة التذكرة وحفظ رد الإدارة.');
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const renderOrdersList = (list: ServiceOrder[], emptyText: string) => {
    if (list.length === 0) {
      return (
        <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-8 text-center text-sm text-[#6E6D68]">
          {emptyText}
        </div>
      );
    }
    return (
      <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl overflow-x-auto">
        <table className="w-full text-sm min-w-[820px]">
          <thead className="bg-[#F3ECDD] text-[#50514E] text-xs">
            <tr>
              <th className="text-right py-3 px-4 font-semibold">الطلب</th>
              <th className="text-right py-3 px-4 font-semibold">العميل</th>
              <th className="text-right py-3 px-4 font-semibold">الخدمة والموقع</th>
              <th className="text-right py-3 px-4 font-semibold">الموافقات / الفني</th>
              <th className="text-right py-3 px-4 font-semibold">الحالة</th>
              <th className="text-right py-3 px-4 font-semibold">متابعة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E2DC]">
            {list.map((o) => {
              const hasFee = fees.some((f) => f.orderId === o.id);
              return (
                <tr key={o.id} className="hover:bg-[#FAF6EE]">
                  <td className="py-3.5 px-4 font-mono-tabular font-bold text-[#1D1F21]">
                    #{o.orderNumber}
                    <p className="text-[11px] font-normal text-[#6E6D68] mt-0.5">
                      {formatArabicDate(o.createdAt)}
                    </p>
                  </td>
                  <td className="py-3.5 px-4">
                    <p className="font-medium text-[#1D1F21]">{o.clientName}</p>
                    <p className="text-xs text-[#6E6D68] font-mono-tabular">كود {o.clientCode}</p>
                  </td>
                  <td className="py-3.5 px-4">
                    <p className="font-medium text-[#1D1F21]">{o.serviceName}</p>
                    <p className="text-xs text-[#6E6D68]">
                      {formatAdminLocation(o.governorate, o.city, o.district)}
                    </p>
                  </td>
                  <td className="py-3.5 px-4">
                    {o.acceptedProviderName ? (
                      <div>
                        <p className="font-medium text-[#1D1F21]">{o.acceptedProviderName}</p>
                        <p className="text-xs text-[#6E6D68] font-mono-tabular">
                          كود {o.acceptedProviderCode}
                        </p>
                        {o.mutualAccepted && !hasFee && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                () => adminCreateFeeRecordForOrder(o, settings.providerFeeEgp),
                                `تم تسجيل رسوم الطلب #${o.orderNumber} (${settings.providerFeeEgp} ج.م).`,
                              )
                            }
                            className="text-[11px] font-bold text-[#2A2D2F] underline mt-0.5 cursor-pointer"
                          >
                            تسجيل رسوم ({settings.providerFeeEgp} ج.م)
                          </button>
                        )}
                      </div>
                    ) : (o.acceptedCount ?? 0) > 0 ? (
                      <span className="text-xs font-bold text-[#2F5227]">
                        وافق {o.acceptedCount} مقدم خدمة
                      </span>
                    ) : (
                      <span className="text-xs text-[#9E9B93]">بانتظار موافقة مقدم خدمة</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-xs font-semibold text-[#26292B]">
                    {getAdminOrderStatusLabel(o)}
                  </td>
                  <td className="py-3.5 px-4">
                    <button
                      type="button"
                      onClick={() => setSelectedOrder(o)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#EAE4D8] hover:bg-[#DED6C6] text-[#1D1F21] text-xs font-bold cursor-pointer whitespace-nowrap"
                    >
                      متابعة الطلب
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const handleProviderReview = async (
    provider: ProviderProfile,
    nextStatus: ProviderProfile['status'],
  ) => {
    const note = (providerNoteDrafts[provider.uid] ?? '').trim();
    if (nextStatus === 'needs_info' && !note) {
      setError('يرجى كتابة ملاحظة توضح البيانات المطلوب استكمالها قبل الضغط على "طلب استكمال البيانات".');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await adminSetProviderStatus(provider, nextStatus, note || undefined);
      setProviderNoteDrafts((prev) => ({ ...prev, [provider.uid]: '' }));
      setNotice(`تم تحديث حالة ${provider.displayName} إلى "${PROVIDER_STATUS_LABELS_AR[nextStatus]}".`);
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const renderProvidersList = (list: ProviderProfile[]) => {
    if (list.length === 0) {
      return (
        <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-8 text-center text-sm text-[#6E6D68]">
          لا يوجد مقدمو خدمة في هذا القسم.
        </div>
      );
    }
    return (
      <div className="space-y-3">
        {list.map((p) => {
          const avg = p.ratingCount > 0 ? (p.ratingSum / p.ratingCount).toFixed(1) : '—';
          const linkedUser = userById.get(p.uid);
          return (
            <div key={p.uid} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E6D68]">
                    <span className="font-mono-tabular font-bold text-[#26292B]">كود {p.userCode}</span>
                    <span aria-hidden="true">·</span>
                    <span>{p.specialtyName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#26292B]">{PROVIDER_STATUS_LABELS_AR[p.status]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">★ {avg} ({p.ratingCount})</span>
                  </div>
                  <p className="font-display font-bold text-lg text-[#1D1F21]">{p.displayName}</p>
                  <p className="text-xs text-[#50514E]">
                    {formatAdminLocation(p.governorate, p.city, p.district)} · {p.workplace}
                    {linkedUser?.phone && (
                      <>
                        {' · '}
                        <span dir="ltr" className="font-mono-tabular font-bold">
                          {toLocalEgyptianDisplay(linkedUser.phone)}
                        </span>
                      </>
                    )}
                  </p>
                  {p.adminNote && (
                    <p className="text-xs font-medium text-[#7A4B0E] bg-[#FFF8E7] border border-[#E6D096] px-3 py-1.5 rounded-lg inline-block mt-1">
                      ملاحظة الإدارة الحالية: {p.adminNote}
                    </p>
                  )}
                  {(p.idFrontUrl || p.idBackUrl || p.selfieVideoUrl) && (
                    <div className="flex flex-wrap gap-3 pt-1 text-xs font-bold">
                      {p.idFrontUrl && (
                        <a href={p.idFrontUrl} target="_blank" rel="noreferrer" className="text-[#2A2D2F] underline">
                          صورة البطاقة (أمام)
                        </a>
                      )}
                      {p.idBackUrl && (
                        <a href={p.idBackUrl} target="_blank" rel="noreferrer" className="text-[#2A2D2F] underline">
                          صورة البطاقة (خلف)
                        </a>
                      )}
                      {p.selfieVideoUrl && (
                        <a href={p.selfieVideoUrl} target="_blank" rel="noreferrer" className="text-[#2A2D2F] underline">
                          فيديو التحقق
                        </a>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  {p.status !== 'approved' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleProviderReview(p, 'approved')}
                      className="min-h-[38px] px-4 rounded-xl bg-[#2F5227] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      موافقة
                    </button>
                  )}
                  {(p.status === 'pending' || p.status === 'needs_info') && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleProviderReview(p, 'rejected')}
                      className="min-h-[38px] px-4 rounded-xl bg-[#EAE4D8] text-[#26292B] text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      رفض
                    </button>
                  )}
                  {(p.status === 'pending' || p.status === 'needs_info' || p.status === 'rejected') && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleProviderReview(p, 'needs_info')}
                      className="min-h-[38px] px-4 rounded-xl bg-[#FFF8E7] text-[#7A4B0E] border border-[#E6D096] text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      طلب استكمال البيانات
                    </button>
                  )}
                  {p.status === 'approved' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleProviderReview(p, 'suspended')}
                      className="min-h-[38px] px-4 rounded-xl bg-[#F3ECDD] text-[#6B5326] text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      إيقاف الحساب
                    </button>
                  )}
                  {p.status !== 'banned' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleProviderReview(p, 'banned')}
                      className="min-h-[38px] px-4 rounded-xl bg-[#FDF2F2] text-[#8B2626] border border-[#E6B8B8] text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      حظر نهائي
                    </button>
                  )}
                </div>
              </div>

              <input
                type="text"
                value={providerNoteDrafts[p.uid] ?? ''}
                onChange={(e) =>
                  setProviderNoteDrafts((prev) => ({ ...prev, [p.uid]: e.target.value }))
                }
                placeholder="ملاحظة للمقدم (مطلوبة عند طلب استكمال البيانات، اختيارية عند الرفض أو الإيقاف)..."
                className="w-full min-h-[40px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-xs"
              />
            </div>
          );
        })}
      </div>
    );
  };

  const renderTicketsList = (list: SupportTicket[]) => {
    if (list.length === 0) {
      return (
        <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-8 text-center text-sm text-[#6E6D68]">
          لا توجد رسائل أو شكاوى في هذا القسم.
        </div>
      );
    }
    return (
      <div className="space-y-4">
        {list.map((t) => (
          <div key={t.id} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-display font-bold text-base text-[#1D1F21]">{t.subject}</p>
                <p className="text-xs text-[#6E6D68]">
                  {t.userName} · كود <span className="font-mono-tabular">{t.userCode}</span>
                  {t.userPhone ? ` · ${t.userPhone}` : ''} · {formatArabicDate(t.createdAt)}
                </p>
              </div>
              <span className="text-xs font-semibold text-[#26292B]">
                {TICKET_STATUS_LABELS_AR[t.status]}
              </span>
            </div>
            <p className="text-sm text-[#3A3D3F]">{t.message}</p>
            <div className="pt-2 border-t border-[#E5E2DC] flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={replyDrafts[t.id] ?? t.adminReply ?? ''}
                onChange={(e) => setReplyDrafts((p) => ({ ...p, [t.id]: e.target.value }))}
                placeholder="اكتب رد الإدارة..."
                className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => handleReplyTicket(t, 'in_review')}
                className="min-h-[42px] px-4 rounded-xl bg-[#EAE4D8] text-[#26292B] text-xs font-bold cursor-pointer"
              >
                قيد المراجعة
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleReplyTicket(t, 'resolved')}
                className="min-h-[42px] px-4 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-xs font-bold cursor-pointer"
              >
                حفظ الرد وحل
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-16">
      <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-3xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-[#6E6D68] mb-1">
            الإدارة · مراقبة لحظية دون التدخل في قبول أو رفض الطلبات بين العميل والفني
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#1D1F21]">
            لوحة تحكم الإدارة
          </h1>
        </div>
        {services.length === 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={handleSeed}
            className="min-h-[46px] px-6 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold cursor-pointer"
          >
            تهيئة جميع الخدمات الـ 50 ورسوم 10 ج.م
          </button>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[#FDF2F2] border border-[#E6B8B8] text-[#8B2626] text-sm flex justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}
      {notice && (
        <div className="p-4 rounded-xl bg-[#F2F6F0] border border-[#C5D6BF] text-[#2F5227] text-sm flex justify-between gap-3">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      <CodeSearchBox
        title="بحث شامل في المنصة بالكود أو الاسم أو رقم الهاتف"
        users={users}
        providers={providers}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Admin Navigation Rail */}
        <aside className="lg:col-span-3 bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-2.5 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const count = countForSection(item.key);
            const active = section === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setSection(item.key)}
                className={`min-h-[42px] px-3.5 rounded-xl flex items-center justify-between gap-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'bg-[#2A2D2F] text-[#FAF6EE]' : 'text-[#50514E] hover:bg-[#EAE4D8] hover:text-[#1D1F21]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {count !== null && (
                  <span className={`font-mono-tabular text-[11px] ${active ? 'text-[#FAF6EE]/80' : 'text-[#6E6D68]'}`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        {/* Main Admin Section Viewport */}
        <div className="lg:col-span-9 space-y-5 min-w-0">
          {section === 'new_orders' && (
            <>
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">1. الطلبات الجديدة ({newOrders.length})</h2>
              {renderOrdersList(newOrders, 'لا توجد طلبات جديدة حالياً.')}
            </>
          )}

          {section === 'new_clients' && (
            <>
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">2. العملاء الجدد ({newClients.length})</h2>
              <div className="space-y-3">
                {newClients.map((u) => (
                  <div key={u.uid} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="font-display font-bold text-base text-[#1D1F21]">
                        {u.displayName}{' '}
                        <span className="font-mono-tabular text-xs font-semibold text-[#6E6D68]">· كود {u.userCode}</span>
                      </p>
                      <p className="text-xs text-[#50514E]" dir="ltr">{u.phone}</p>
                      <p className="text-xs text-[#6E6D68]">
                        {formatAdminLocation(u.governorate, u.city, u.district)} · {ACCOUNT_STATUS_LABELS_AR[u.accountStatus]}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {u.accountStatus !== 'active' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              () => adminSetUserAccountStatus(u, 'active'),
                              `تم إعادة تفعيل حساب ${u.displayName}.`,
                            )
                          }
                          className="min-h-[38px] px-4 rounded-xl bg-[#2F5227] text-white text-xs font-bold cursor-pointer"
                        >
                          إعادة تفعيل
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              () => adminSetUserAccountStatus(u, 'suspended'),
                              `تم إيقاف حساب ${u.displayName} مؤقتاً.`,
                            )
                          }
                          className="min-h-[38px] px-4 rounded-xl bg-[#EAE4D8] text-[#26292B] text-xs font-bold cursor-pointer"
                        >
                          إيقاف مؤقت
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditUser(u)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#EAF3FF] text-[#073486] border border-[#B6D5FA] text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        تعديل
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteUser(u)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#FDF2F2] text-[#8B2626] border border-[#E6B8B8] text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        حذف
                      </button>
                    </div>
                  </div>
                ))}
                {newClients.length === 0 && (
                  <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-8 text-center text-sm text-[#6E6D68]">
                    لا يوجد عملاء مسجلون بعد.
                  </div>
                )}
              </div>
            </>
          )}

          {section === 'client_contacts' && (
            <>
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">3. العملاء الراغبون في التواصل مع الإدارة</h2>
              {renderTicketsList(clientContacts)}
            </>
          )}

          {section === 'completed_orders' && (
            <>
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">4. الطلبات المكتملة ({completedOrders.length})</h2>
              {renderOrdersList(completedOrders, 'لا توجد طلبات مكتملة بعد.')}
            </>
          )}

          {section === 'in_progress_orders' && (
            <>
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">5. الطلبات قيد التنفيذ ({inProgressOrders.length})</h2>
              {renderOrdersList(inProgressOrders, 'لا توجد طلبات قيد التنفيذ حالياً.')}
            </>
          )}

          {section === 'new_providers' && (
            <>
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">6. مقدمو الخدمة الجدد ({newProviders.length})</h2>
              {renderProvidersList(newProviders)}
            </>
          )}

          {section === 'all_providers' && (
            <>
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">7. جميع مقدمي الخدمة ({providers.length})</h2>
              {renderProvidersList(providers)}
            </>
          )}

          {section === 'client_complaints' && (
            <>
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">8. شكاوى العملاء</h2>
              {renderTicketsList(clientComplaints)}
            </>
          )}

          {section === 'provider_complaints' && (
            <>
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">9. شكاوى مقدمي الخدمة</h2>
              {renderTicketsList(providerComplaints)}
            </>
          )}

          {section === 'parts_shops' && (
            <>
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">محلات قطع الغيار ({partsShops.length})</h2>
              <div className="space-y-3">
                {partsShops.map((shop) => (
                  <div key={shop.uid} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="font-display font-bold text-base text-[#1D1F21]">
                        {shop.shopName} <span className="font-mono-tabular text-xs text-[#6E6D68]">· كود {shop.userCode}</span>
                      </p>
                      <p className="text-xs text-[#50514E]">
                        {shop.specialtyName} · {shop.governorate} – {shop.city} · {PROVIDER_STATUS_LABELS_AR[shop.status]}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {shop.status !== 'approved' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              () => adminSetPartsShopStatus(shop, 'approved'),
                              `تم اعتماد محل ${shop.shopName}.`,
                            )
                          }
                          className="min-h-[38px] px-4 rounded-xl bg-[#2F5227] text-white text-xs font-bold cursor-pointer"
                        >
                          اعتماد
                        </button>
                      )}
                      {shop.status !== 'suspended' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              () => adminSetPartsShopStatus(shop, 'suspended'),
                              `تم إيقاف محل ${shop.shopName}.`,
                            )
                          }
                          className="min-h-[38px] px-4 rounded-xl bg-[#EAE4D8] text-[#26292B] text-xs font-bold cursor-pointer"
                        >
                          إيقاف
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {partsShops.length === 0 && (
                  <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-8 text-center text-sm text-[#6E6D68]">
                    لا توجد محلات قطع غيار مسجلة بعد.
                  </div>
                )}
              </div>
            </>
          )}

          {/* Reviews Management */}
          {section === 'reviews' && (
            <div className="space-y-4">
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">
                إدارة التقييمات ({reviews.length})
              </h2>
              {reviews.length === 0 ? (
                <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-8 text-center text-sm text-[#6E6D68]">
                  لا توجد تقييمات مسجلة بعد.
                </div>
              ) : (
                <div className="space-y-3">
                  {reviews.map((r) => (
                    <div key={r.id} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E6D68]">
                          <span className="font-mono-tabular font-bold text-[#1D1F21]">★ {r.rating} / 5</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">طلب #{r.orderNumber}</span>
                          <span aria-hidden="true">·</span>
                          <span>{r.clientName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatArabicDate(r.createdAt)}</span>
                        </div>
                        <p className="text-sm text-[#3A3D3F]">{r.comment || 'بدون تعليق مكتوب'}</p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            () => adminDeleteReview(r.id),
                            `تم حذف التقييم الخاص بالطلب #${r.orderNumber}.`,
                          )
                        }
                        className="min-h-[36px] px-3.5 rounded-xl bg-[#FDF2F2] text-[#8B2626] border border-[#E6B8B8] text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        حذف التقييم
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Notifications Management */}
          {section === 'notifications' && (
            <div className="space-y-5">
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">
                إدارة الإشعارات ({notifications.length})
              </h2>
              <form onSubmit={handleSendAdminNotification} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { key: 'single' as const, label: 'مستخدم محدد' },
                    { key: 'all_clients' as const, label: 'جميع العملاء النشطين' },
                    { key: 'all_providers' as const, label: 'جميع مقدمي الخدمة المعتمدين' },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setNotifTarget(opt.key)}
                      className={`min-h-[40px] px-3 rounded-xl text-xs font-bold cursor-pointer border ${
                        notifTarget === opt.key
                          ? 'bg-[#2A2D2F] text-[#FAF6EE] border-[#2A2D2F]'
                          : 'bg-[#FAF6EE] text-[#50514E] border-[#D0CCC4]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {notifTarget === 'single' && (
                  <input
                    type="text"
                    required
                    value={notifUserCode}
                    onChange={(e) => setNotifUserCode(e.target.value)}
                    placeholder="كود المستخدم أو رقم هاتفه (مثال: 1001 أو 010...)"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
                  />
                )}
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={notifTitle}
                  onChange={(e) => setNotifTitle(e.target.value)}
                  placeholder="عنوان الإشعار"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
                />
                <textarea
                  rows={3}
                  required
                  maxLength={400}
                  value={notifBody}
                  onChange={(e) => setNotifBody(e.target.value)}
                  placeholder="نص الإشعار الذي سيظهر لحظياً للمستلمين..."
                  className="w-full px-3.5 py-3 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] px-6 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold cursor-pointer inline-flex items-center gap-2 disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  {busy ? 'جاري الإرسال...' : 'إرسال الإشعار الآن'}
                </button>
              </form>

              <div className="space-y-2.5">
                {notifications.slice(0, 40).map((n) => {
                  const rec = userById.get(n.recipientId);
                  return (
                    <div key={n.id} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-4 flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <p className="font-display font-bold text-sm text-[#1D1F21]">{n.title}</p>
                        <p className="text-xs text-[#50514E]">{n.body}</p>
                        <p className="text-[11px] text-[#6E6D68]">
                          المستلم: {rec ? `${rec.displayName} (كود ${rec.userCode})` : n.recipientId} · {n.isRead ? 'مقروء' : 'غير مقروء'} · {formatArabicDate(n.createdAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runAction(() => adminDeleteNotification(n.id), 'تم حذف الإشعار.')}
                        className="min-h-[34px] px-3 rounded-xl bg-[#FDF2F2] text-[#8B2626] border border-[#E6B8B8] text-xs font-bold cursor-pointer"
                      >
                        حذف
                      </button>
                    </div>
                  );
                })}
                {notifications.length === 0 && (
                  <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-8 text-center text-sm text-[#6E6D68]">
                    لا توجد إشعارات مسجلة بعد.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Admin Access & Permissions Management */}
          {section === 'admins' && (
            <div className="space-y-5">
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">
                إدارة صلاحيات المديرين (Super Admin)
              </h2>
              {isSuperAdmin ? (
                <form onSubmit={handleGrantAdminByQuery} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 space-y-3">
                  <p className="text-xs text-[#50514E] leading-relaxed">
                    لأمان كامل، لا تُحفظ أي كلمات مرور داخل الكود أو قاعدة البيانات. حساب الإدارة الرئيسي محمي برتبة <strong>super_admin</strong>، ولا يمكن منح أو سحب صلاحيات مديرين آخرين إلا من قِبل الإدارة الرئيسية فقط.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      required
                      value={promoteQuery}
                      onChange={(e) => setPromoteQuery(e.target.value)}
                      placeholder="كود المستخدم أو رقم الهاتف أو البريد الإلكتروني المسجل"
                      className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="min-h-[44px] px-6 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-xs font-bold cursor-pointer shrink-0 disabled:opacity-60"
                    >
                      منح صلاحية مدير مفوّض
                    </button>
                  </div>
                </form>
              ) : (
                <div className="bg-[#FFF8E7] border border-[#E6D096] rounded-2xl p-4 text-xs text-[#7A4B0E]">
                  إضافة أو سحب صلاحيات المديرين متاح حصرياً لحساب الإدارة الرئيسي (Super Admin).
                </div>
              )}

              <div className="space-y-2.5">
                {adminRecords.map((adm) => {
                  const linked = userById.get(adm.uid);
                  const isSelf = auth.currentUser?.uid === adm.uid;
                  const isRecordSuperAdmin =
                    adm.role === 'super_admin' ||
                    adm.email?.toLowerCase() === ADMIN_EMAIL ||
                    linked?.email?.toLowerCase() === ADMIN_EMAIL;
                  return (
                    <div key={adm.uid} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-display font-bold text-sm text-[#1D1F21] flex flex-wrap items-center gap-2">
                          <span>{linked ? `${linked.displayName} (كود ${linked.userCode})` : adm.email || adm.uid}</span>
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            isRecordSuperAdmin
                              ? 'bg-[#2A2D2F] text-[#FAF6EE]'
                              : 'bg-[#EAE4D8] text-[#26292B]'
                          }`}>
                            {isRecordSuperAdmin ? 'super_admin · الإدارة الرئيسية' : 'admin · مدير مفوّض'}
                          </span>
                          {isSelf && <span className="text-xs text-[#2F5227]">(حسابك الحالي)</span>}
                        </p>
                        <p className="text-xs text-[#6E6D68]" dir="ltr">
                          {linked ? `${toLocalEgyptianDisplay(linked.phone)} · ${ROLE_LABELS_AR[linked.primaryRole]}` : adm.uid}
                        </p>
                      </div>
                      {isSuperAdmin && linked && !isSelf && !isRecordSuperAdmin && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              () => adminSetAdminAccess(linked, false),
                              `تم سحب صلاحية الإدارة من ${linked.displayName}.`,
                            )
                          }
                          className="min-h-[36px] px-3.5 rounded-xl bg-[#FDF2F2] text-[#8B2626] border border-[#E6B8B8] text-xs font-bold cursor-pointer"
                        >
                          سحب الصلاحية
                        </button>
                      )}
                    </div>
                  );
                })}
                {adminRecords.length === 0 && (
                  <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-6 text-center text-xs text-[#6E6D68]">
                    حساب الإدارة الرئيسي الموثّق مفعّل حالياً. يمكنك إضافة مديرين إضافيين بالأعلى.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Dynamic Advertising Banner Management */}
          {section === 'ads' && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-xl font-bold text-[#1D1F21]">
                  إدارة الإعلانات المتحركة ({ads.length})
                </h2>
                <p className="text-xs text-[#6E6D68] mt-1">
                  تظهر الإعلانات المفعّلة بالتتابع داخل المساحة الإعلانية الرئيسية للعميل بمتوسط 4 ثوانٍ لكل شريحة (أو المدة التي تحددها). عند عدم وجود إعلانات مفعّلة، يظهر شعار B.souHooLA والعبارة الأصلية تلقائياً.
                </p>
              </div>

              <form onSubmit={handleSaveAd} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#50514E] mb-1">عنوان الإعلان *</label>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={adTitle}
                      onChange={(e) => setAdTitle(e.target.value)}
                      placeholder="مثال: خصم 20% على صيانة التكييفات"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#50514E] mb-1">نص العرض / الوصف القصير</label>
                    <input
                      type="text"
                      maxLength={220}
                      value={adSubtitle}
                      onChange={(e) => setAdSubtitle(e.target.value)}
                      placeholder="مثال: لفترة محدودة داخل تطبيق بسهولة"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#50514E] mb-1">نص زر/شارة العرض (اختياري)</label>
                    <input
                      type="text"
                      maxLength={40}
                      value={adCtaText}
                      onChange={(e) => setAdCtaText(e.target.value)}
                      placeholder="اطلب الآن"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#50514E] mb-1">ترتيب الظهور</label>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      value={adSort}
                      onChange={(e) => setAdSort(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#50514E] mb-1">مدة العرض (بالثواني: 2–30)</label>
                    <input
                      type="number"
                      min={2}
                      max={30}
                      value={adDurationSec}
                      onChange={(e) => setAdDurationSec(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm font-mono-tabular"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#50514E] mb-1">رابط الصورة (https://) أو ارفع صورة بالجانب</label>
                    <input
                      type="text"
                      dir="ltr"
                      maxLength={600}
                      value={adImageUrl}
                      onChange={(e) => setAdImageUrl(e.target.value)}
                      placeholder="https://example.com/banner.jpg"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-xs font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#50514E] mb-1">رفع صورة الإعلان من جهازك</label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setAdImageFile(e.target.files?.[0] || null)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-xs file:ml-2 file:rounded-lg file:border-0 file:bg-[#2A2D2F] file:px-3 file:py-1 file:text-xs file:text-[#FAF6EE] file:cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#50514E] mb-1">رابط عند الضغط على الإعلان (اختياري)</label>
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={600}
                    value={adLinkUrl}
                    onChange={(e) => setAdLinkUrl(e.target.value)}
                    placeholder="https://example.com/offer"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-xs font-mono-tabular"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adIsActive}
                    onChange={(e) => setAdIsActive(e.target.checked)}
                    className="w-4 h-4 accent-[#2A2D2F]"
                  />
                  تفعيل الإعلان وظهوره فوراً للعملاء
                </label>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[44px] px-6 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold cursor-pointer disabled:opacity-60"
                  >
                    {busy ? 'جاري الحفظ...' : editingAdId ? 'حفظ تعديلات الإعلان' : 'إضافة الإعلان'}
                  </button>
                  {editingAdId && (
                    <button
                      type="button"
                      onClick={resetAdForm}
                      className="min-h-[44px] px-5 rounded-xl bg-[#EAE4D8] text-[#26292B] text-sm font-bold cursor-pointer"
                    >
                      إلغاء التعديل
                    </button>
                  )}
                </div>
              </form>

              <div className="space-y-3">
                {ads.map((ad) => (
                  <div
                    key={ad.id}
                    className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      {ad.imageUrl ? (
                        <img
                          src={ad.imageUrl}
                          alt={ad.title}
                          referrerPolicy="no-referrer"
                          className="w-24 h-14 rounded-xl object-cover border border-[#D5CFC4] shrink-0"
                        />
                      ) : (
                        <div className="w-24 h-14 rounded-xl bg-gradient-to-l from-[#0054CC] to-[#0B73ED] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                          إعلان نصي
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-display font-bold text-sm text-[#1D1F21] truncate">
                          {ad.sortOrder}. {ad.title}
                        </p>
                        {ad.subtitle && (
                          <p className="text-xs text-[#50514E] truncate">{ad.subtitle}</p>
                        )}
                        <p className="text-[11px] text-[#6E6D68] mt-0.5 font-mono-tabular">
                          المدة: {ad.durationSec} ث · {ad.isActive ? 'مفعّل' : 'متوقف'}
                          {ad.linkUrl ? ' · يحتوي رابطاً' : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            async () => {
                              await adminUpsertAd(ad.id, {
                                title: ad.title,
                                subtitle: ad.subtitle,
                                ctaText: ad.ctaText,
                                imageUrl: ad.imageUrl,
                                linkUrl: ad.linkUrl,
                                sortOrder: ad.sortOrder,
                                durationSec: ad.durationSec,
                                isActive: !ad.isActive,
                              });
                            },
                            ad.isActive ? 'تم إيقاف الإعلان.' : 'تم تفعيل الإعلان.',
                          )
                        }
                        className="min-h-[36px] px-3.5 rounded-xl bg-[#EAE4D8] text-xs font-bold cursor-pointer"
                      >
                        {ad.isActive ? 'إيقاف' : 'تفعيل'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAdId(ad.id);
                          setAdTitle(ad.title);
                          setAdSubtitle(ad.subtitle || '');
                          setAdCtaText(ad.ctaText || '');
                          setAdImageUrl(ad.imageUrl || '');
                          setAdImageFile(null);
                          setAdLinkUrl(ad.linkUrl || '');
                          setAdSort(ad.sortOrder);
                          setAdDurationSec(ad.durationSec || 4);
                          setAdIsActive(ad.isActive);
                        }}
                        className="min-h-[36px] px-3.5 rounded-xl bg-[#F3ECDD] text-xs font-bold cursor-pointer"
                      >
                        تعديل
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            () => adminDeleteAd(ad.id),
                            'تم حذف الإعلان.',
                          )
                        }
                        className="min-h-[36px] px-3 rounded-xl bg-[#FDF2F2] text-[#8B2626] border border-[#E6B8B8] text-xs font-bold cursor-pointer"
                      >
                        حذف
                      </button>
                    </div>
                  </div>
                ))}
                {ads.length === 0 && (
                  <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-8 text-center text-sm text-[#6E6D68]">
                    لا توجد إعلانات مضافة بعد. يظهر حالياً شعار B.souHooLA والعبارة الأصلية للعملاء.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Dynamic Services Management */}
          {section === 'services' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold text-[#1D1F21]">
                  إدارة الخدمات والتصنيفات الديناميكية ({services.length})
                </h2>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSeed}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#EAE4D8] hover:bg-[#DED6C6] text-[#1D1F21] text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-4 h-4" />
                  تهيئة الخدمات الـ 50 في قاعدة البيانات
                </button>
              </div>
              <form onSubmit={handleSaveService} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-[#6E6D68] mb-1">معرّف الخدمة (إنجليزي)</label>
                    <input
                      type="text"
                      dir="ltr"
                      required
                      disabled={Boolean(editingSvcId)}
                      value={editingSvcId ?? svcId}
                      onChange={(e) => setSvcId(e.target.value)}
                      placeholder="plumbing / electrician"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm font-mono-tabular disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#6E6D68] mb-1">اسم الخدمة بالعربية</label>
                    <input
                      type="text"
                      required
                      value={svcNameAr}
                      onChange={(e) => setSvcNameAr(e.target.value)}
                      placeholder="مثال: سباك"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#6E6D68] mb-1">الترتيب</label>
                    <input
                      type="number"
                      min={1}
                      value={svcSort}
                      onChange={(e) => setSvcSort(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm font-mono-tabular"
                    />
                  </div>
                </div>
                <input
                  type="text"
                  required
                  value={svcDescAr}
                  onChange={(e) => setSvcDescAr(e.target.value)}
                  placeholder="وصف مختصر للخدمة يظهر للعملاء..."
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-xs text-[#6E6D68] mb-1">رابط صورة الخدمة (أو ارفع صورة جديدة)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={svcImageUrl}
                      onChange={(e) => setSvcImageUrl(e.target.value)}
                      placeholder="/assets/services/plumbing.png أو https://..."
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#6E6D68] mb-1">رفع صورة من الجهاز (اختياري)</label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setSvcImageFile(e.target.files?.[0] || null)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-xs"
                    />
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-6 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold cursor-pointer disabled:opacity-60"
                  >
                    <Plus className="w-4 h-4" />
                    {editingSvcId ? 'حفظ التعديل' : 'إضافة خدمة'}
                  </button>
                  {editingSvcId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSvcId(null);
                        setSvcNameAr('');
                        setSvcDescAr('');
                        setSvcImageUrl('');
                        setSvcImageFile(null);
                      }}
                      className="min-h-[44px] px-4 rounded-xl bg-[#EAE4D8] text-sm font-medium cursor-pointer"
                    >
                      إلغاء
                    </button>
                  )}
                </div>
              </form>

              <div className="space-y-3">
                {services.map((s) => (
                  <div key={s.id} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-16 h-11 rounded-lg bg-[#EAE4D8] overflow-hidden shrink-0 border border-[#D5CFC4]">
                        {s.imageUrl ? (
                          <img
                            src={s.imageUrl}
                            alt={s.nameAr}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#6E6D68]">
                            <Wrench className="w-4 h-4" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-display font-bold text-base text-[#1D1F21]">
                          {s.sortOrder}. {s.nameAr}{' '}
                          <span className="font-mono-tabular text-xs text-[#6E6D68]">({s.id})</span> ·{' '}
                          <span className="text-xs">{s.isActive ? 'مفعّلة' : 'متوقفة'}</span>
                        </p>
                        <p className="text-xs text-[#50514E] truncate">{s.descriptionAr}</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            () =>
                              adminUpsertService(
                                s.id,
                                {
                                  nameAr: s.nameAr,
                                  descriptionAr: s.descriptionAr,
                                  iconKey: s.iconKey,
                                  imageUrl: s.imageUrl || '',
                                  isActive: !s.isActive,
                                  sortOrder: s.sortOrder,
                                },
                                false,
                              ),
                            s.isActive ? `تم إيقاف خدمة "${s.nameAr}".` : `تم تفعيل خدمة "${s.nameAr}".`,
                          )
                        }
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#EAE4D8] text-xs font-bold cursor-pointer"
                      >
                        {s.isActive ? 'إيقاف' : 'تفعيل'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSvcId(s.id);
                          setSvcNameAr(s.nameAr);
                          setSvcDescAr(s.descriptionAr);
                          setSvcImageUrl(s.imageUrl || '');
                          setSvcImageFile(null);
                          setSvcSort(s.sortOrder);
                        }}
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#F3ECDD] text-xs font-bold cursor-pointer"
                      >
                        تعديل
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            () => adminDeleteService(s.id),
                            `تم حذف خدمة "${s.nameAr}".`,
                          )
                        }
                        className="min-h-[38px] px-3 rounded-xl bg-[#FDF2F2] text-[#8B2626] border border-[#E6B8B8] text-xs font-bold cursor-pointer"
                      >
                        حذف
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Fees & Settings */}
          {section === 'fees_settings' && (
            <div className="space-y-5">
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">نظام الإيرادات ورسوم مقدم الخدمة</h2>
              <form onSubmit={handleSaveSettings} className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5 space-y-4">
                <p className="text-xs text-[#6E6D68]">
                  الرسوم تُطبّق على مقدم الخدمة فقط عند تأكيد قبول الطلب ولا تظهر أبداً للعميل. لا يوجد اشتراك شهري أو محفظة عميل.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[#3A3D3F] mb-1">
                      رسوم الطلب المؤكد (جنيه مصري)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      value={feeInput}
                      onChange={(e) => setFeeInput(e.target.value)}
                      className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-base font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#3A3D3F] mb-1">
                      هاتف دعم الإدارة (اختياري)
                    </label>
                    <input
                      type="tel"
                      dir="ltr"
                      inputMode="tel"
                      value={supportPhoneInput}
                      onChange={(e) => setSupportPhoneInput(e.target.value)}
                      placeholder="01012345678"
                      className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm font-mono-tabular text-right"
                    />
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowRegInput}
                    onChange={(e) => setAllowRegInput(e.target.checked)}
                    className="w-4 h-4 accent-[#2A2D2F]"
                  />
                  السماح بتسجيل حسابات جديدة
                </label>
                <div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[46px] px-7 rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold cursor-pointer"
                  >
                    حفظ الإعدادات
                  </button>
                </div>
              </form>

              <div className="grid grid-cols-2 gap-4">
                <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5">
                  <p className="text-xs text-[#6E6D68]">إجمالي المستحق</p>
                  <p className="font-mono-tabular text-2xl font-bold text-[#1D1F21]">{totalRevenueDue} ج.م</p>
                </div>
                <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5">
                  <p className="text-xs text-[#6E6D68]">إجمالي المحصّل</p>
                  <p className="font-mono-tabular text-2xl font-bold text-[#2F5227]">{totalRevenuePaid} ج.م</p>
                </div>
              </div>

              <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl overflow-x-auto">
                <table className="w-full text-sm min-w-[600px]">
                  <thead className="bg-[#F3ECDD] text-xs text-[#50514E]">
                    <tr>
                      <th className="text-right py-3 px-4">الطلب</th>
                      <th className="text-right py-3 px-4">الفني</th>
                      <th className="text-right py-3 px-4">المبلغ</th>
                      <th className="text-right py-3 px-4">الحالة</th>
                      <th className="text-right py-3 px-4">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E2DC]">
                    {fees.map((f) => (
                      <tr key={f.orderId}>
                        <td className="py-3 px-4 font-mono-tabular">#{f.orderNumber}</td>
                        <td className="py-3 px-4">{f.providerName} ({f.providerCode})</td>
                        <td className="py-3 px-4 font-mono-tabular">{f.amountEgp} ج.م</td>
                        <td className="py-3 px-4">{f.status === 'paid' ? 'مدفوع' : f.status === 'waived' ? 'معفى' : 'مستحق'}</td>
                        <td className="py-3 px-4 flex gap-2">
                          {f.status !== 'paid' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runAction(
                                  () => adminUpdateFeeStatus(f.orderId, 'paid'),
                                  `تم تحديد رسوم الطلب #${f.orderNumber} كمدفوعة.`,
                                )
                              }
                              className="text-xs font-bold text-[#2F5227] underline cursor-pointer"
                            >
                              تحديد كمدفوع
                            </button>
                          )}
                          {f.status !== 'waived' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runAction(
                                  () => adminUpdateFeeStatus(f.orderId, 'waived'),
                                  `تم إعفاء الطلب #${f.orderNumber} من الرسوم.`,
                                )
                              }
                              className="text-xs text-[#6E6D68] underline cursor-pointer"
                            >
                              إعفاء
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {fees.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-sm text-[#6E6D68]">
                          لا توجد رسوم مسجلة بعد.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Reports & Statistics */}
          {section === 'reports' && (
            <div className="space-y-5">
              <h2 className="font-display text-xl font-bold text-[#1D1F21]">التقارير والإحصائيات</h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5">
                  <p className="text-xs text-[#6E6D68]">إجمالي الطلبات</p>
                  <p className="font-mono-tabular text-3xl font-bold text-[#1D1F21]">{orders.length}</p>
                </div>
                <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5">
                  <p className="text-xs text-[#6E6D68]">إجمالي المستخدمين</p>
                  <p className="font-mono-tabular text-3xl font-bold text-[#1D1F21]">{users.length}</p>
                </div>
                <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5">
                  <p className="text-xs text-[#6E6D68]">مقدمو الخدمة</p>
                  <p className="font-mono-tabular text-3xl font-bold text-[#1D1F21]">{providers.length}</p>
                </div>
                <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-5">
                  <p className="text-xs text-[#6E6D68]">الإيرادات المتوقعة</p>
                  <p className="font-mono-tabular text-3xl font-bold text-[#1D1F21]">
                    {totalRevenueDue + totalRevenuePaid} ج.م
                  </p>
                </div>
              </div>

              <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-6">
                <h3 className="font-display font-bold text-base text-[#1D1F21] mb-4">توزيع حالات الطلبات</h3>
                <div className="h-[260px] w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E2DC" />
                      <XAxis dataKey="name" stroke="#50514E" fontSize={12} />
                      <YAxis allowDecimals={false} stroke="#50514E" fontSize={12} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#2A2D2F" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Live Order Monitoring & Provider Approvals Modal (Read-only oversight) */}
      {selectedOrder && (() => {
        const liveOrder = orders.find((o) => o.id === selectedOrder.id) || selectedOrder;
        return (
          <div
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setSelectedOrder(null)}
          >
            <div
              className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-3xl p-6 max-w-2xl w-full max-h-[88vh] overflow-y-auto space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-[#6E6D68] font-mono-tabular">
                    متابعة الطلب والموافقات (مراقبة فقط) · #{liveOrder.orderNumber}
                  </p>
                  <h3 className="font-display text-xl font-bold text-[#1D1F21] mt-0.5">
                    {liveOrder.serviceName} – {liveOrder.governorate}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="p-1.5 rounded-lg hover:bg-[#EAE4D8] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="bg-[#F3ECDD] rounded-xl p-3">
                  <p className="text-[#6E6D68]">حالة الطلب الحالية</p>
                  <p className="font-bold text-[#1D1F21] mt-1">{getAdminOrderStatusLabel(liveOrder)}</p>
                </div>
                <div className="bg-[#F3ECDD] rounded-xl p-3">
                  <p className="text-[#6E6D68]">تم العرض على</p>
                  <p className="font-mono-tabular font-bold text-[#1D1F21] mt-1">
                    {liveOrder.notifiedProviderCount ?? 0} مقدم خدمة
                  </p>
                </div>
                <div className="bg-[#F3ECDD] rounded-xl p-3">
                  <p className="text-[#6E6D68]">عدد الموافقين</p>
                  <p className="font-mono-tabular font-bold text-[#2F5227] mt-1">
                    {selectedOrderResponses.filter((r) => r.action === 'accepted').length}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5 text-sm">
                <p className="text-xs font-bold text-[#6E6D68]">العميل والموقع</p>
                <p className="text-[#1D1F21] font-medium">
                  {liveOrder.clientName} (كود <span className="font-mono-tabular">{liveOrder.clientCode}</span>) · {formatAdminLocation(liveOrder.governorate, liveOrder.city, liveOrder.district)}
                </p>
                <p className="text-sm text-[#50514E]">{liveOrder.description}</p>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {liveOrder.status !== 'cancelled' && liveOrder.status !== 'completed' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        () => adminUpdateOrderStatus(liveOrder.id, 'cancelled'),
                        `تم إلغاء الطلب #${liveOrder.orderNumber}.`,
                      )
                    }
                    className="min-h-[36px] px-4 rounded-xl bg-[#EAE4D8] text-[#26292B] text-xs font-bold cursor-pointer"
                  >
                    إلغاء الطلب إدارياً
                  </button>
                )}
                {liveOrder.status !== 'completed' && liveOrder.mutualAccepted && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        () => adminUpdateOrderStatus(liveOrder.id, 'completed'),
                        `تم إغلاق الطلب #${liveOrder.orderNumber} كمكتمل.`,
                      )
                    }
                    className="min-h-[36px] px-4 rounded-xl bg-[#2F5227] text-white text-xs font-bold cursor-pointer"
                  >
                    تحديد كمكتمل
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await runAction(
                      () => adminDeleteOrder(liveOrder.id),
                      `تم حذف الطلب #${liveOrder.orderNumber}.`,
                    );
                    setSelectedOrder(null);
                  }}
                  className="min-h-[36px] px-4 rounded-xl bg-[#FDF2F2] text-[#8B2626] border border-[#E6B8B8] text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  حذف الطلب
                </button>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-[#E5E2DC]">
                <h4 className="font-display font-bold text-base text-[#1D1F21]">
                  سجل موافقات وردود مقدمي الخدمة ({selectedOrderResponses.length})
                </h4>
                {selectedOrderResponses.length === 0 ? (
                  <p className="text-xs text-[#6E6D68]">
                    لا توجد ردود من مقدمي الخدمة على هذا الطلب حتى الآن.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedOrderResponses.map((resp) => {
                      const isChosen =
                        liveOrder.acceptedProviderId === resp.providerId && liveOrder.mutualAccepted;
                      const statusLabel = isChosen
                        ? 'تم اختياره من العميل'
                        : resp.action === 'accepted'
                          ? 'وافق'
                          : 'رفض';
                      return (
                        <div
                          key={resp.providerId}
                          className={`rounded-xl p-3.5 border flex flex-wrap items-center justify-between gap-2 text-xs ${
                            isChosen
                              ? 'bg-[#F2F6F0] border-[#C5D6BF]'
                              : resp.action === 'accepted'
                                ? 'bg-[#FAF6EE] border-[#D5CFC4]'
                                : 'bg-[#FDF2F2] border-[#E6B8B8]'
                          }`}
                        >
                          <div>
                            <p className="font-bold text-sm text-[#1D1F21]">
                              {resp.providerName}{' '}
                              <span className="font-mono-tabular text-xs text-[#6E6D68]">
                                (كود {resp.providerCode})
                              </span>
                            </p>
                            <p className="text-[#6E6D68] mt-0.5">
                              وقت الرد: {formatArabicDate(resp.createdAt)}
                              {resp.note ? ` · ${resp.note}` : ''}
                            </p>
                          </div>
                          <span className="font-bold text-[#1D1F21]">{statusLabel}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Edit User Account Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-5">
          <form
            onSubmit={handleSaveEditedUser}
            className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-3xl p-6 max-w-md w-full space-y-4 text-right"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#1D1F21]">
                تعديل بيانات الحساب (كود {editingUser.userCode})
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 cursor-pointer text-[#6E6D68]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#50514E] mb-1">الاسم</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#50514E] mb-1">رقم الهاتف المصري</label>
                <input
                  type="tel"
                  dir="ltr"
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm font-mono-tabular text-right"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#50514E] mb-1">حالة الحساب</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as AccountStatus)}
                  disabled={editingUser.email?.toLowerCase() === ADMIN_EMAIL}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-sm disabled:opacity-60"
                >
                  <option value="active">{ACCOUNT_STATUS_LABELS_AR.active}</option>
                  <option value="suspended">{ACCOUNT_STATUS_LABELS_AR.suspended}</option>
                  <option value="banned">{ACCOUNT_STATUS_LABELS_AR.banned}</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={editGov}
                  onChange={(e) => setEditGov(e.target.value)}
                  placeholder="المحافظة"
                  className="min-h-[40px] px-2.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-xs"
                />
                <input
                  type="text"
                  value={editCity}
                  onChange={(e) => setEditCity(e.target.value)}
                  placeholder="المدينة"
                  className="min-h-[40px] px-2.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-xs"
                />
                <input
                  type="text"
                  value={editDistrict}
                  onChange={(e) => setEditDistrict(e.target.value)}
                  placeholder="المنطقة"
                  className="min-h-[40px] px-2.5 rounded-xl bg-[#FAF6EE] border border-[#D0CCC4] text-xs"
                />
              </div>
            </div>
            <div className="flex gap-2.5 pt-1">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[44px] rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                حفظ التعديلات
              </button>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="flex-1 min-h-[44px] rounded-xl bg-[#EAE4D8] text-[#26292B] text-sm font-medium cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete User Modal */}
      {confirmDeleteUser && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-5">
          <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-3xl p-6 max-w-sm w-full text-center space-y-4">
            <h3 className="font-display text-xl font-bold text-[#1D1F21]">تأكيد حذف الحساب</h3>
            <p className="text-sm text-[#50514E]">
              هل أنت متأكد من حذف بيانات الحساب <strong>{confirmDeleteUser.displayName}</strong> (كود{' '}
              <span className="font-mono-tabular">{confirmDeleteUser.userCode}</span>)؟
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={busy || confirmDeleteUser.email?.toLowerCase() === ADMIN_EMAIL}
                onClick={async () => {
                  await runAction(
                    () => adminDeleteUserRecord(confirmDeleteUser),
                    'تم حذف الحساب بنجاح.',
                  );
                  setConfirmDeleteUser(null);
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-[#8B2626] text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                تأكيد الحذف
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteUser(null)}
                className="flex-1 min-h-[44px] rounded-xl bg-[#EAE4D8] text-[#26292B] text-sm font-medium cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
