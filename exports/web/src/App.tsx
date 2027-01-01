import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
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
  ClipboardList,
  Home,
  LogOut,
  Receipt,
  Shield,
  Star,
  Store,
  User as UserIcon,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { ADMIN_EMAIL, auth, db } from './lib/firebase';
import { consumeGoogleRedirectResult, signOutUnified } from './lib/googleAuth';
import { ensureSuperAdminRecord, fetchActiveServices, markNotificationRead } from './lib/db';
import { registerFcmTokenIfSupported } from './lib/fcm';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BrandMark } from './components/BrandMark';
import { LandingPage } from './components/LandingPage';
import { AuthView } from './components/AuthView';
import { ClientAuthView } from './components/ClientAuthView';
import { ClientDashboard } from './components/ClientDashboard';
import { ProviderDashboard, type ProviderTab } from './components/ProviderDashboard';
import { PartsShopDashboard } from './components/PartsShopDashboard';
import { AdminDashboard } from './components/AdminDashboard';
import {
  formatArabicDate,
  type AppNotification,
  type PartsShop,
  type ProviderProfile,
  type ServiceCategory,
  type UserProfile,
  type UserRole,
} from './types';

function AppInner() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [provider, setProvider] = useState<ProviderProfile | null>(null);
  const [shop, setShop] = useState<PartsShop | null>(null);
  const [services, setServices] = useState<ServiceCategory[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [view, setView] = useState<'landing' | 'auth' | 'app'>('landing');
  const [preferredRole, setPreferredRole] = useState<UserRole>('client');
  const [activeWorkspace, setActiveWorkspace] = useState<UserRole>('client');
  const [clientTab, setClientTab] = useState<'home' | 'new_order' | 'orders' | 'reviews' | 'account' | 'providers' | 'support'>('home');
  const [providerTab, setProviderTab] = useState<ProviderTab>('home');
  const [activeClientOrdersCount, setActiveClientOrdersCount] = useState(0);
  const [showNotifs, setShowNotifs] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [isAdminDoc, setIsAdminDoc] = useState(false);
  const [adminRoleLevel, setAdminRoleLevel] = useState<'super_admin' | 'admin' | null>(null);
  const [adminCheckReady, setAdminCheckReady] = useState(false);
  const [externalAuthError, setExternalAuthError] = useState('');
  const bootstrappedAdminUidRef = useRef<string | null>(null);
  const viewRef = useRef<'landing' | 'auth' | 'app'>(view);
  const preferredRoleRef = useRef<UserRole>(preferredRole);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  useEffect(() => {
    preferredRoleRef.current = preferredRole;
  }, [preferredRole]);

  const isBootstrappedAdmin =
    Boolean(fbUser?.email && fbUser.email.toLowerCase() === ADMIN_EMAIL && fbUser.emailVerified);
  const isUnverifiedAdminAccount =
    Boolean(fbUser?.email && fbUser.email.toLowerCase() === ADMIN_EMAIL && !fbUser.emailVerified);
  const isSuperAdmin = isBootstrappedAdmin || adminRoleLevel === 'super_admin';
  const isVerifiedAdmin = isBootstrappedAdmin || isAdminDoc;

  // Load active services for landing and dashboards
  useEffect(() => {
    void fetchActiveServices().then(setServices);
    const unsub = onSnapshot(
      query(collection(db, 'services'), where('isActive', '==', true), limit(120)),
      (snap) => {
        setServices(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ServiceCategory, 'id'>) }))
            .sort((a, b) => a.sortOrder - b.sortOrder),
        );
      },
      () => {},
    );
    return unsub;
  }, []);

  // Check once on startup for a completed browser Google redirect sign-in result
  useEffect(() => {
    let active = true;
    void consumeGoogleRedirectResult().then((outcome) => {
      if (!active) return;
      if (outcome.intendedRole) {
        setPreferredRole(outcome.intendedRole);
      }
      if (outcome.errorMessage) {
        setExternalAuthError(outcome.errorMessage);
        setView('auth');
      } else if (outcome.userCredential) {
        setExternalAuthError('');
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Auth listener
  useEffect(() => {
    return onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setProvider(null);
        setShop(null);
        setNotifications([]);
        setIsAdminDoc(false);
        setAdminRoleLevel(null);
        bootstrappedAdminUidRef.current = null;
        setAdminCheckReady(true);
        setLoadingProfile(false);
      } else {
        setAdminCheckReady(false);
      }
    });
  }, []);

  // Live check against trusted /admins/{uid} RBAC document
  useEffect(() => {
    if (!fbUser) {
      setIsAdminDoc(false);
      setAdminRoleLevel(null);
      setAdminCheckReady(true);
      return;
    }
    const unsubAdmin = onSnapshot(
      doc(db, 'admins', fbUser.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { role?: 'super_admin' | 'admin' };
          setIsAdminDoc(true);
          setAdminRoleLevel(data.role === 'super_admin' ? 'super_admin' : 'admin');
        } else {
          setIsAdminDoc(false);
          setAdminRoleLevel(null);
        }
        setAdminCheckReady(true);
      },
      () => {
        setIsAdminDoc(false);
        setAdminRoleLevel(null);
        setAdminCheckReady(true);
      },
    );
    return unsubAdmin;
  }, [fbUser]);

  // Idempotent Super Admin Firestore record bootstrap (strictly for verified ADMIN_EMAIL only)
  useEffect(() => {
    if (!fbUser || !adminCheckReady || !isBootstrappedAdmin) return;
    if (bootstrappedAdminUidRef.current === fbUser.uid) return;
    bootstrappedAdminUidRef.current = fbUser.uid;
    void ensureSuperAdminRecord({
      uid: fbUser.uid,
      email: fbUser.email,
      displayName: fbUser.displayName,
      emailVerified: fbUser.emailVerified,
    }).catch((err) => {
      console.warn('Super admin bootstrap check failed:', err);
    });
  }, [fbUser, adminCheckReady, isBootstrappedAdmin]);

  // Subscribe to user profile, optional provider profile, optional shop profile, and notifications
  useEffect(() => {
    if (!fbUser || !adminCheckReady) return;
    setLoadingProfile(true);
    void registerFcmTokenIfSupported(fbUser.uid);
    const unsubUser = onSnapshot(
      doc(db, 'users', fbUser.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
          const hasValidPhone = Boolean(data.phone && data.phone.trim().length >= 8);
          if (!hasValidPhone && !isVerifiedAdmin) {
            setPreferredRole(
              data.primaryRole === 'provider'
                ? 'provider'
                : data.primaryRole === 'parts_shop'
                  ? 'parts_shop'
                  : 'client',
            );
            setView('auth');
            setLoadingProfile(false);
            return;
          }
          const activeIntendedRole = preferredRoleRef.current;
          const isRoleMismatchFromAuth =
            viewRef.current === 'auth' &&
            !isVerifiedAdmin &&
            data.primaryRole !== 'admin' &&
            activeIntendedRole !== 'admin' &&
            data.primaryRole !== activeIntendedRole &&
            !(activeIntendedRole === 'provider' && data.hasProviderAccount) &&
            !(activeIntendedRole === 'parts_shop' && data.hasPartsShopAccount);
          if (isRoleMismatchFromAuth) {
            setLoadingProfile(false);
            return;
          }
          setActiveWorkspace((prev) => {
            if (isVerifiedAdmin) return 'admin';
            if (data.primaryRole === 'provider') return 'provider';
            if (prev === 'provider' && data.hasProviderAccount) return 'provider';
            if (prev === 'parts_shop' && data.hasPartsShopAccount) return 'parts_shop';
            return data.primaryRole === 'admin' ? 'client' : data.primaryRole;
          });
          setView('app');
        } else {
          setProfile(null);
          if (isVerifiedAdmin) {
            setActiveWorkspace('admin');
            setView('app');
          } else {
            setView('auth');
          }
        }
        setLoadingProfile(false);
      },
      () => setLoadingProfile(false),
    );

    const unsubProv = onSnapshot(
      doc(db, 'providers', fbUser.uid),
      (snap) => setProvider(snap.exists() ? (snap.data() as ProviderProfile) : null),
      () => setProvider(null),
    );

    const unsubShop = onSnapshot(
      doc(db, 'partsShops', fbUser.uid),
      (snap) => setShop(snap.exists() ? (snap.data() as PartsShop) : null),
      () => setShop(null),
    );

    const unsubNotifs = onSnapshot(
      query(
        collection(db, 'notifications'),
        where('recipientId', '==', fbUser.uid),
        orderBy('createdAt', 'desc'),
        limit(30),
      ),
      (snap) => setNotifications(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }))),
      () => {},
    );

    return () => {
      unsubUser();
      unsubProv();
      unsubShop();
      unsubNotifs();
    };
  }, [fbUser, adminCheckReady, isVerifiedAdmin]);

  const handleSignOut = async () => {
    await signOutUnified();
    setExternalAuthError('');
    setView('landing');
    setShowNotifs(false);
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  if (!authReady || (fbUser && (!adminCheckReady || (loadingProfile && !profile && !isVerifiedAdmin)))) {
    return (
      <div className="min-h-screen bg-[#FFFFFF] flex items-center justify-center">
        <img
          src="/assets/brand/splash_b_icon.png"
          alt="B"
          className="w-40 h-40 sm:w-48 sm:h-48 object-contain select-none"
        />
      </div>
    );
  }

  if (view === 'landing') {
    return (
      <LandingPage
        services={services}
        isSignedIn={Boolean(fbUser && (profile || isVerifiedAdmin))}
        userDisplayName={profile?.displayName}
        onGoToDashboard={() => setView('app')}
        onStartAuth={(role) => {
          setPreferredRole(role || 'client');
          if (fbUser && (profile || isVerifiedAdmin)) {
            setView('app');
          } else {
            setView('auth');
          }
        }}
      />
    );
  }

  if (isUnverifiedAdminAccount) {
    return (
      <div dir="rtl" className="min-h-screen bg-[#FAF6EE] flex items-center justify-center p-5">
        <div className="max-w-md w-full bg-[#FDFBF7] border border-[#E6D096] rounded-3xl p-7 text-center space-y-4">
          <Shield className="w-12 h-12 text-[#7A4B0E] mx-auto" />
          <h1 className="font-display text-xl font-extrabold text-[#1D1F21]">
            تأكيد بريد الإدارة الرئيسي مطلوب
          </h1>
          <p className="text-sm text-[#50514E] leading-relaxed">
            تم تسجيل الدخول بحساب <strong>{ADMIN_EMAIL}</strong>، ولكن البريد الإلكتروني غير موثّق بعد (Email Verified = false). لحماية لوحة التحكم، يرجى تأكيد البريد الإلكتروني من Firebase Console أو تسجيل الدخول بحساب Google لنفس البريد مرة واحدة ثم إعادة المحاولة.
          </p>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full min-h-[46px] rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold cursor-pointer"
          >
            تسجيل الخروج
          </button>
        </div>
      </div>
    );
  }

  const missingRequiredPhone =
    Boolean(fbUser && !isVerifiedAdmin && (!profile || !profile.phone || profile.phone.trim().length < 8));

  // Cross-role enforcement: if user signed in via Google with an account already registered
  // under a different role, keep them on their original account (never let them register both roles).
  const isCrossRoleMismatch =
    Boolean(
      fbUser &&
      profile &&
      !isVerifiedAdmin &&
      profile.primaryRole !== 'admin' &&
      preferredRole !== 'admin' &&
      view === 'auth' &&
      profile.primaryRole !== preferredRole &&
      !(preferredRole === 'provider' && profile.hasProviderAccount) &&
      !(preferredRole === 'parts_shop' && profile.hasPartsShopAccount),
    );

  if (isCrossRoleMismatch && profile) {
    return (
      <div dir="rtl" className="min-h-screen bg-[#FFFFFF] flex items-center justify-center p-5">
        <div className="max-w-sm w-full bg-[#F7FAFF] border-2 border-[#7FB9FF] rounded-3xl p-6 text-center space-y-4 shadow-xl">
          <img
            src="/assets/brand/splash_b_icon.png"
            alt="B"
            className="w-20 h-20 object-contain mx-auto select-none"
          />
          <p className="font-display font-extrabold text-base text-[#073486] leading-relaxed">
            هذا الرقم أو البريد الإلكتروني مسجل بالفعل بنوع مستخدم آخر.
          </p>
          <p className="text-xs text-[#3F5880]">
            يمكنك الدخول إلى حسابك الأصلي فقط أو تسجيل الخروج لاستخدام رقم أو بريد إلكتروني مختلف.
          </p>
          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                setActiveWorkspace(profile.primaryRole);
                setView('app');
              }}
              className="w-full min-h-[46px] rounded-full bg-gradient-to-b from-[#0A7AF0] to-[#004CC2] text-white text-sm font-bold cursor-pointer"
            >
              الدخول إلى حسابي الأصلي
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full min-h-[44px] rounded-full bg-[#EAF3FF] text-[#073486] text-sm font-bold cursor-pointer"
            >
              تسجيل الخروج
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (
    view === 'auth' ||
    missingRequiredPhone ||
    (!profile && !isVerifiedAdmin)
  ) {
    if (preferredRole === 'client' && (!profile || profile.primaryRole === 'client')) {
      return (
        <ClientAuthView
          firebaseUser={fbUser}
          existingProfile={profile}
          externalAuthError={externalAuthError}
          onClearExternalAuthError={() => setExternalAuthError('')}
          onBack={() => setView('landing')}
          onProfileCompleted={(newProfile) => {
            setExternalAuthError('');
            setProfile(newProfile);
            setActiveWorkspace(newProfile.primaryRole);
            setView('app');
          }}
        />
      );
    }
    return (
      <AuthView
        firebaseUser={fbUser}
        existingProfile={profile}
        preferredRole={preferredRole}
        services={services}
        externalAuthError={externalAuthError}
        onClearExternalAuthError={() => setExternalAuthError('')}
        onBack={() => setView('landing')}
        onProfileCompleted={(newProfile) => {
          setExternalAuthError('');
          setProfile(newProfile);
          setActiveWorkspace(newProfile.primaryRole);
          setView('app');
        }}
      />
    );
  }

  const canUseAdmin = isVerifiedAdmin;
  const canUseProvider = Boolean(provider || profile?.hasProviderAccount);
  const canUsePartsShop = Boolean(shop || profile?.hasPartsShopAccount);
  const canUseClient = Boolean(profile && (profile.primaryRole !== 'provider' || canUseAdmin));

  if (profile && !canUseAdmin && (profile.accountStatus === 'suspended' || profile.accountStatus === 'banned')) {
    return (
      <div dir="rtl" className="min-h-screen bg-[#FAF6EE] flex items-center justify-center p-5">
        <div className="max-w-md w-full bg-[#FDFBF7] border border-[#E6B8B8] rounded-3xl p-7 text-center space-y-4">
          <Shield className="w-12 h-12 text-[#8B2626] mx-auto" />
          <h1 className="font-display text-xl font-extrabold text-[#1D1F21]">
            {profile.accountStatus === 'banned' ? 'تم حظر هذا الحساب' : 'تم إيقاف هذا الحساب مؤقتاً'}
          </h1>
          <p className="text-sm text-[#50514E] leading-relaxed">
            لا يمكنك استخدام خدمات بسهولة حالياً لأن حالة حسابك (كود <span className="font-mono-tabular font-bold">{profile.userCode}</span>) هي{' '}
            <strong>{profile.accountStatus === 'banned' ? 'محظور' : 'موقوف'}</strong>. يرجى التواصل مع إدارة المنصة للمراجعة.
          </p>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full min-h-[46px] rounded-xl bg-[#2A2D2F] text-[#FAF6EE] text-sm font-bold cursor-pointer"
          >
            تسجيل الخروج
          </button>
        </div>
      </div>
    );
  }

  const isClientView = activeWorkspace === 'client' && canUseClient;

  return (
    <div className={`min-h-screen flex flex-col ${isClientView ? 'bg-gradient-to-b from-[#EFF7FF] via-[#F7FBFF] to-[#EEF6FF] text-[#08245B]' : 'bg-[#FAF6EE] text-[#26292B]'}`}>
      {/* Compact Workspace Top Bar (kept identical for Provider, Parts Shop & Admin; Client uses its own mockup header inside ClientDashboard) */}
      {!isClientView && (
      <header className="sticky top-0 z-30 bg-[#FAF6EE]/95 backdrop-blur-md border-b border-[#E5E2DC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setView('landing')}
            className="cursor-pointer whitespace-nowrap shrink-0"
          >
            <BrandMark compact />
          </button>

          {/* Desktop Workspace Navigation Links */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#50514E]">
            {activeWorkspace === 'provider' && (
              <>
                <button type="button" onClick={() => setProviderTab('home')} className={`cursor-pointer whitespace-nowrap ${providerTab === 'home' ? 'text-[#1D1F21] font-bold' : 'hover:text-[#1D1F21]'}`}>الرئيسية</button>
                <button type="button" onClick={() => setProviderTab('inbox')} className={`cursor-pointer whitespace-nowrap ${providerTab === 'inbox' ? 'text-[#1D1F21] font-bold' : 'hover:text-[#1D1F21]'}`}>طلبات جديدة</button>
                <button type="button" onClick={() => setProviderTab('notifications')} className={`cursor-pointer whitespace-nowrap ${providerTab === 'notifications' ? 'text-[#1D1F21] font-bold' : 'hover:text-[#1D1F21]'}`}>الإشعارات</button>
                <button type="button" onClick={() => setProviderTab('completed')} className={`cursor-pointer whitespace-nowrap ${providerTab === 'completed' ? 'text-[#1D1F21] font-bold' : 'hover:text-[#1D1F21]'}`}>طلبات تم تنفيذها</button>
                <button type="button" onClick={() => setProviderTab('reviews')} className={`cursor-pointer whitespace-nowrap ${providerTab === 'reviews' ? 'text-[#1D1F21] font-bold' : 'hover:text-[#1D1F21]'}`}>التقييمات</button>
                <button type="button" onClick={() => setProviderTab('profile')} className={`cursor-pointer whitespace-nowrap ${providerTab === 'profile' ? 'text-[#1D1F21] font-bold' : 'hover:text-[#1D1F21]'}`}>حسابي</button>
              </>
            )}
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowNotifs(true)}
              aria-label="الإشعارات"
              className="relative w-10 h-10 rounded-xl bg-[#EAE4D8] text-[#26292B] flex items-center justify-center hover:bg-[#DED6C6] cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#2A2D2F] text-[#FAF6EE] text-[10px] font-mono-tabular font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="تسجيل الخروج"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-[#EAE4D8] text-[#26292B] text-xs font-bold hover:bg-[#DED6C6] cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">خروج</span>
            </button>
          </div>
        </div>
      </header>
      )}

      {/* Workspace Role Switcher Toolbar (shown when user has multiple roles) */}
      {(canUseProvider || canUseAdmin || canUsePartsShop) && (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EAE4D8] rounded-xl">
            {canUseClient && (
              <button
                type="button"
                onClick={() => setActiveWorkspace('client')}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeWorkspace === 'client' ? 'bg-[#FDFBF7] text-[#1D1F21] shadow-sm' : 'text-[#6E6D68]'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                العميل
              </button>
            )}
            {canUseProvider && (
              <button
                type="button"
                onClick={() => setActiveWorkspace('provider')}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeWorkspace === 'provider' ? 'bg-[#FDFBF7] text-[#1D1F21] shadow-sm' : 'text-[#6E6D68]'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                مقدم خدمة
              </button>
            )}
            {canUsePartsShop && (
              <button
                type="button"
                onClick={() => setActiveWorkspace('parts_shop')}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeWorkspace === 'parts_shop' ? 'bg-[#FDFBF7] text-[#1D1F21] shadow-sm' : 'text-[#6E6D68]'
                }`}
              >
                <Store className="w-3.5 h-3.5" />
                محل قطع غيار
              </button>
            )}
            {canUseAdmin && (
              <button
                type="button"
                onClick={() => setActiveWorkspace('admin')}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeWorkspace === 'admin' ? 'bg-[#FDFBF7] text-[#1D1F21] shadow-sm' : 'text-[#6E6D68]'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                الإدارة
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className={`flex-1 w-full mx-auto ${isClientView ? 'max-w-5xl px-0 sm:px-4 pt-0' : 'max-w-7xl px-4 sm:px-6 pt-5'}`}>
        {activeWorkspace === 'admin' && canUseAdmin && <AdminDashboard isSuperAdmin={isSuperAdmin} />}

        {activeWorkspace === 'client' && canUseClient && profile && (
          <ClientDashboard
            profile={profile}
            services={services}
            activeTab={clientTab}
            userPhotoUrl={
              Object.prototype.hasOwnProperty.call(profile, 'photoUrl')
                ? (profile.photoUrl || null)
                : (fbUser?.photoURL || null)
            }
            unreadCount={unreadCount}
            onOpenNotifications={() => setShowNotifs(true)}
            onSignOut={handleSignOut}
            onTabChange={setClientTab}
            onProviderActivated={() => setActiveWorkspace('provider')}
            onActiveOrdersCountChange={setActiveClientOrdersCount}
          />
        )}

        {activeWorkspace === 'provider' && profile && provider && (
          <ProviderDashboard
            profile={profile}
            provider={provider}
            services={services}
            activeTab={providerTab}
            userPhotoUrl={fbUser?.photoURL || null}
            notifications={notifications}
            unreadCount={unreadCount}
            onMarkNotificationRead={(notifId) => void markNotificationRead(notifId)}
            onTabChange={setProviderTab}
          />
        )}

        {activeWorkspace === 'provider' && profile && !provider && (
          <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-8 text-center text-sm text-[#6E6D68]">
            جاري تحميل بيانات حساب مقدم الخدمة...
          </div>
        )}

        {activeWorkspace === 'parts_shop' && profile && shop && (
          <PartsShopDashboard profile={profile} shop={shop} services={services} />
        )}

        {activeWorkspace === 'parts_shop' && profile && !shop && (
          <div className="bg-[#FDFBF7] border border-[#D5CFC4] rounded-2xl p-8 text-center text-sm text-[#6E6D68]">
            جاري تحميل بيانات محل قطع الغيار...
          </div>
        )}
      </main>

      {/* Client Fixed Bottom Navigation Bar (5 sections matching attached mockup: الرئيسية، طلباتي، التقييمات، الإشعارات، حسابي) */}
      {activeWorkspace === 'client' && (
        <nav
          aria-label="التنقل الرئيسي للعميل"
          className="fixed bottom-0 left-0 right-0 z-30 bg-white/98 backdrop-blur-md border-t border-[#CBE0FF] shadow-[0_-6px_22px_-10px_rgba(7,52,134,0.2)]"
        >
          <div className="max-w-2xl mx-auto grid grid-cols-5 h-[68px]">
            {[
              { key: 'home' as const, label: 'الرئيسية', icon: Home, match: ['home', 'new_order', 'providers'] },
              { key: 'orders' as const, label: 'طلباتي', icon: ClipboardList, match: ['orders'], badge: activeClientOrdersCount },
              { key: 'reviews' as const, label: 'التقييمات', icon: Star, match: ['reviews'] },
              { key: 'notifications' as const, label: 'الإشعارات', icon: Bell, match: [] as string[], badge: unreadCount },
              { key: 'account' as const, label: 'حسابي', icon: UserIcon, match: ['account', 'support'] },
            ].map((item) => {
              const Icon = item.icon;
              const active = item.key !== 'notifications' && item.match.includes(clientTab);
              return (
                <button
                  key={item.key}
                  type="button"
                  data-testid={`client-nav-${item.key}`}
                  onClick={() => {
                    if (item.key === 'notifications') {
                      setShowNotifs(true);
                    } else {
                      setClientTab(item.key);
                    }
                  }}
                  className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] sm:text-xs transition-colors cursor-pointer ${
                    active ? 'text-[#0060DF] font-extrabold' : 'text-[#0A2B66] font-bold hover:text-[#0060DF]'
                  }`}
                >
                  <span className="relative inline-flex">
                    <Icon className={`w-6 h-6 ${active ? 'text-[#0060DF]' : 'text-[#0A2B66]'}`} />
                    {item.badge && item.badge > 0 ? (
                      <span className="absolute -top-1.5 -left-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E11D24] text-white text-[10px] font-mono-tabular font-bold flex items-center justify-center border border-white shadow-sm">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    ) : null}
                  </span>
                  <span className="whitespace-nowrap">{item.label}</span>
                  {active && (
                    <span className="absolute bottom-0 w-12 h-1 rounded-t-full bg-[#0060DF]" />
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {activeWorkspace === 'provider' && (
        <nav
          aria-label="التنقل الرئيسي لمقدم الخدمة"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#FAF6EE]/95 backdrop-blur-md border-t border-[#D5CFC4] grid grid-cols-4 h-16"
        >
          {[
            { key: 'home' as const, label: 'الرئيسية', icon: Home, match: ['home'] as string[], target: 'home' as ProviderTab },
            { key: 'orders' as const, label: 'الطلبات', icon: ClipboardList, match: ['inbox', 'my_orders', 'completed'] as string[], target: 'inbox' as ProviderTab },
            { key: 'notifications' as const, label: 'الإشعارات', icon: Bell, match: ['notifications'] as string[], target: 'notifications' as ProviderTab, badge: unreadCount },
            { key: 'profile' as const, label: 'حسابي', icon: UserIcon, match: ['profile', 'reviews', 'fees', 'support'] as string[], target: 'profile' as ProviderTab },
          ].map((item) => {
            const Icon = item.icon;
            const active = item.match.includes(providerTab);
            return (
              <button
                key={item.key}
                type="button"
                data-testid={`provider-nav-${item.key}`}
                onClick={() => setProviderTab(item.target)}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] cursor-pointer ${
                  active ? 'text-[#1D1F21] font-bold' : 'text-[#6E6D68]'
                }`}
              >
                <span className="relative inline-flex">
                  <Icon className="w-5 h-5" />
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute -top-1.5 -left-2 min-w-[16px] h-[16px] px-1 rounded-full bg-[#2A2D2F] text-[#FAF6EE] text-[9px] font-mono-tabular font-bold flex items-center justify-center">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : null}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Notifications Drawer */}
      {showNotifs && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex justify-start">
          <div className="w-full max-w-sm bg-[#FAF6EE] h-full border-l border-[#D5CFC4] flex flex-col">
            <div className="px-5 h-14 border-b border-[#E5E2DC] flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-[#1D1F21]">الإشعارات</h3>
              <button type="button" onClick={() => setShowNotifs(false)} className="cursor-pointer p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {notifications.length === 0 ? (
                <p className="text-sm text-[#6E6D68] text-center py-8">لا توجد إشعارات حالياً.</p>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      if (!n.isRead) void markNotificationRead(n.id);
                      if (n.orderId) {
                        if (activeWorkspace === 'client' && canUseClient) {
                          setClientTab('orders');
                          setShowNotifs(false);
                        } else if (activeWorkspace === 'provider' && canUseProvider) {
                          setProviderTab(n.title.includes('طلب جديد') ? 'inbox' : 'my_orders');
                          setShowNotifs(false);
                        }
                      }
                    }}
                    className={`w-full text-right p-4 rounded-2xl border cursor-pointer transition-colors ${
                      n.isRead
                        ? 'bg-[#FDFBF7] border-[#E5E2DC]'
                        : 'bg-[#F3ECDD] border-[#D5CFC4]'
                    }`}
                  >
                    <p className="font-display font-bold text-sm text-[#1D1F21]">{n.title}</p>
                    <p className="text-xs text-[#50514E] mt-1 leading-relaxed">{n.body}</p>
                    <p className="text-[11px] text-[#6E6D68] mt-1.5">{formatArabicDate(n.createdAt)}</p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}
