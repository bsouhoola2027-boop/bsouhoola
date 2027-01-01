import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  CircleUserRound,
  Eye,
  EyeOff,
  FileVideo,
  IdCard,
  Loader2,
  Lock,
  MapPin,
  Navigation,
  Smartphone,
  Store,
  UserPlus,
  Wrench,
} from 'lucide-react';
import {
  auth,
  formatFirestoreErrorAr,
  isAdminLoginIdentifier,
  resolveLoginAuthTarget,
} from '../lib/firebase';
import {
  formatGoogleAuthErrorAr,
  signInWithGoogleUnified,
  signOutUnified,
} from '../lib/googleAuth';
import {
  activateProviderAccountForExistingUser,
  checkCrossRoleAccountConflict,
  completeUserRegistration,
  isPhoneReservedByAnotherUser,
  normalizeEmailKey,
  normalizePhoneKey,
  phoneToAuthEmail,
  uploadProviderKycFile,
} from '../lib/db';
import {
  detectNearestEgyptGovernorate,
  isInsideEgypt,
  OUTSIDE_EGYPT_ERROR_AR,
} from '../lib/geo';
import {
  EGYPT_PHONE_ERROR,
  normalizeEgyptianMobile,
  toLocalEgyptianDisplay,
} from '../lib/phone';
import {
  PermissionDeniedModal,
  PermissionPromptModal,
  type PermissionKind,
} from './PermissionPromptModal';
import { CROSS_ROLE_DUPLICATE_ERROR_AR, type ServiceCategory, type UserProfile, type UserRole } from '../types';

interface AuthViewProps {
  firebaseUser: FirebaseUser | null;
  existingProfile?: UserProfile | null;
  preferredRole?: UserRole;
  services: ServiceCategory[];
  externalAuthError?: string;
  onClearExternalAuthError?: () => void;
  onBack: () => void;
  onProfileCompleted: (profile: UserProfile) => void;
}

const BsouhoolaLogoHeader: React.FC = () => (
  <div className="flex flex-col items-center select-none" dir="ltr">
    <svg
      viewBox="0 0 220 74"
      className="w-[172px] sm:w-[196px] h-auto"
      aria-hidden="true"
    >
      {/* Royal Blue Roof */}
      <path
        d="M22 50 L110 8 L198 50"
        fill="none"
        stroke="#0052CC"
        strokeWidth="11"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Roof left chimney/edge accent */}
      <path
        d="M44 43 L110 13 L176 43"
        fill="none"
        stroke="#0066E8"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.35"
      />
      {/* 4 Yellow Window Panes */}
      <rect x="93" y="29" width="14" height="14" rx="2.5" fill="#FFCC00" />
      <rect x="113" y="29" width="14" height="14" rx="2.5" fill="#FFCC00" />
      <rect x="93" y="47" width="14" height="14" rx="2.5" fill="#FFCC00" />
      <rect x="113" y="47" width="14" height="14" rx="2.5" fill="#FFCC00" />
      {/* Golden Swoosh Arc */}
      <path
        d="M20 67 Q110 46 200 67 Q110 56 20 67 Z"
        fill="#FFB800"
      />
    </svg>
    <div className="text-[36px] sm:text-[40px] font-extrabold tracking-tight leading-none text-[#0B2D6E] -mt-0.5 font-display">
      B.souHoolA
    </div>
    <div
      dir="rtl"
      className="text-[20px] sm:text-[22px] font-bold text-[#008C3F] mt-1 leading-tight"
    >
      الصعب بقى بسهولة
    </div>
    <svg viewBox="0 0 220 12" className="w-[175px] sm:w-[195px] h-3 mt-0.5" aria-hidden="true">
      <path
        d="M12 8 Q110 1 208 8 Q110 5 12 8 Z"
        fill="#FFC107"
      />
    </svg>
  </div>
);

export const AuthView: React.FC<AuthViewProps> = ({
  firebaseUser,
  existingProfile = null,
  preferredRole = 'provider',
  services,
  externalAuthError,
  onClearExternalAuthError,
  onBack,
  onProfileCompleted,
}) => {
  const isPartsShopFlow = preferredRole === 'parts_shop';
  const isAdminLoginFlow = preferredRole === 'admin';
  const [role] = useState<UserRole>(isPartsShopFlow ? 'parts_shop' : 'provider');
  const [mode, setMode] = useState<'login' | 'register'>(
    firebaseUser && !isAdminLoginFlow ? 'register' : 'login',
  );

  // Login state
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);

  // Registration state
  const [fullName, setFullName] = useState(
    existingProfile?.displayName || firebaseUser?.displayName || '',
  );
  const [regPhone, setRegPhone] = useState(
    toLocalEgyptianDisplay(existingProfile?.phone || firebaseUser?.phoneNumber),
  );
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPass, setShowRegPass] = useState(false);
  const [showRegConfirmPass, setShowRegConfirmPass] = useState(false);

  // Location (silently populated from phone GPS inside Egypt)
  const [gov, setGov] = useState(existingProfile?.governorate || 'مصر');
  const [city, setCity] = useState(existingProfile?.city || 'GPS');
  const [district, setDistrict] = useState(existingProfile?.district || 'GPS');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);

  // Specialty
  const availableServices = useMemo(
    () => (services.length > 0 ? services : [{ id: 'plumbing', nameAr: 'سباك' } as ServiceCategory]),
    [services],
  );
  const [specialtyId, setSpecialtyId] = useState(availableServices[0]?.id || 'plumbing');
  const [workplace, setWorkplace] = useState('');
  const [bio, setBio] = useState('');

  // Parts Shop extra fields
  const [shopName, setShopName] = useState('');
  const [partsSummary, setPartsSummary] = useState('');

  // KYC files & previews
  const [idFrontFile, setIdFrontFile] = useState<File | null>(null);
  const [idBackFile, setIdBackFile] = useState<File | null>(null);
  const [selfieVideoFile, setSelfieVideoFile] = useState<File | null>(null);

  const [idFrontPreview, setIdFrontPreview] = useState<string | null>(null);
  const [idBackPreview, setIdBackPreview] = useState<string | null>(null);
  const [selfieVideoPreview, setSelfieVideoPreview] = useState<string | null>(null);

  const idFrontInputRef = useRef<HTMLInputElement | null>(null);
  const idBackInputRef = useRef<HTMLInputElement | null>(null);
  const selfieVideoInputRef = useRef<HTMLInputElement | null>(null);

  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [permissionPrompt, setPermissionPrompt] = useState<PermissionKind | null>(null);
  const [permissionDenied, setPermissionDenied] = useState<Exclude<PermissionKind, 'files'> | null>(null);

  useEffect(() => {
    if (externalAuthError) {
      setError(externalAuthError);
      onClearExternalAuthError?.();
    }
  }, [externalAuthError, onClearExternalAuthError]);

  // Sync mode if Firebase user signs in via Google
  useEffect(() => {
    if (firebaseUser) {
      if (!isAdminLoginFlow) {
        setMode('register');
      }
      if (firebaseUser.displayName && !fullName) {
        setFullName(firebaseUser.displayName);
      }
      if (firebaseUser.phoneNumber && !regPhone) {
        setRegPhone(toLocalEgyptianDisplay(firebaseUser.phoneNumber));
      }
    }
  }, [firebaseUser, isAdminLoginFlow]);

  // Keep specialtyId aligned with loaded services
  useEffect(() => {
    if (availableServices.length > 0 && !availableServices.some((s) => s.id === specialtyId)) {
      setSpecialtyId(availableServices[0].id);
    }
  }, [availableServices, specialtyId]);

  // Cleanup preview URLs
  useEffect(() => {
    return () => {
      if (idFrontPreview) URL.revokeObjectURL(idFrontPreview);
      if (idBackPreview) URL.revokeObjectURL(idBackPreview);
      if (selfieVideoPreview) URL.revokeObjectURL(selfieVideoPreview);
    };
  }, [idFrontPreview, idBackPreview, selfieVideoPreview]);

  const handleSelectImage = (
    file: File | null,
    side: 'front' | 'back',
  ) => {
    if (!file) return;
    setError('');
    if (!file.type.startsWith('image/')) {
      setError('يرجى اختيار ملف صورة صالح (JPG أو PNG).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('حجم صورة البطاقة يجب ألا يتجاوز 10 ميجابايت.');
      return;
    }
    const url = URL.createObjectURL(file);
    if (side === 'front') {
      if (idFrontPreview) URL.revokeObjectURL(idFrontPreview);
      setIdFrontFile(file);
      setIdFrontPreview(url);
    } else {
      if (idBackPreview) URL.revokeObjectURL(idBackPreview);
      setIdBackFile(file);
      setIdBackPreview(url);
    }
  };

  const handleSelectVideo = (file: File | null) => {
    if (!file) return;
    setError('');
    if (!file.type.startsWith('video/')) {
      setError('يرجى اختيار ملف فيديو صالح للتحقق من الهوية.');
      return;
    }
    if (file.size > 40 * 1024 * 1024) {
      setError('حجم فيديو التحقق يجب ألا يتجاوز 40 ميجابايت.');
      return;
    }
    if (selfieVideoPreview) URL.revokeObjectURL(selfieVideoPreview);
    setSelfieVideoFile(file);
    setSelfieVideoPreview(URL.createObjectURL(file));
  };

  const executeGpsCapture = () => {
    setError('');
    setNotice('');
    if (!navigator.geolocation) {
      setError('متصفحك أو جهازك لا يدعم تحديد الموقع تلقائياً (GPS).');
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        if (!isInsideEgypt(lat, lng)) {
          setLatitude(null);
          setLongitude(null);
          setError(OUTSIDE_EGYPT_ERROR_AR);
          setGpsBusy(false);
          return;
        }
        setLatitude(lat);
        setLongitude(lng);
        const detected = detectNearestEgyptGovernorate(lat, lng);
        if (detected) {
          setGov(detected.governorate);
          setCity(detected.city);
          setDistrict(detected.district);
        }
        setNotice('تم تحديد موقعك الفعلي بنجاح عبر GPS الهاتف داخل مصر.');
        setGpsBusy(false);
      },
      (geoErr) => {
        if (geoErr && geoErr.code === 1) {
          setPermissionDenied('location');
          setError('تم رفض صلاحية الموقع (GPS). يرجى تفعيلها من إعدادات الهاتف للمتابعة.');
        } else {
          setError('تعذّر تحديد الموقع حالياً. تأكد من تشغيل GPS والمحاولة مجدداً.');
        }
        setGpsBusy(false);
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  const handleActivateGps = () => {
    setError('');
    setNotice('');
    setPermissionPrompt('location');
  };

  const handlePhoneLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const target = resolveLoginAuthTarget(loginPhone);
    if (!target) {
      setError('يرجى إدخال رقم موبايل مصري صحيح (11 رقماً) أو البريد الإلكتروني للإدارة.');
      return;
    }
    if (!loginPassword || loginPassword.length < 6) {
      setError('يرجى إدخال كلمة المرور (6 أحرف أو أرقام على الأقل).');
      return;
    }
    setBusy(true);
    setBusyLabel('جاري تسجيل الدخول...');
    try {
      await signInWithEmailAndPassword(auth, target.authEmail, loginPassword);
      if (!target.isAdminIdentifier && target.phone) {
        const conflict = await checkCrossRoleAccountConflict({
          phoneKey: normalizePhoneKey(target.phone),
          intendedRole: role,
          currentUid: auth.currentUser?.uid,
        });
        if (conflict.conflict && conflict.reason === 'other_role') {
          await signOutUnified();
          setError(CROSS_ROLE_DUPLICATE_ERROR_AR);
        }
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found' ||
        code === 'auth/invalid-email'
      ) {
        setError('بيانات الدخول (رقم الهاتف أو البريد الإلكتروني) أو كلمة المرور غير صحيحة.');
      } else {
        setError(formatFirestoreErrorAr(err));
      }
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    setBusyLabel('جاري فتح حساب Google...');
    try {
      const outcome = await signInWithGoogleUnified(role);
      if (outcome.status === 'redirecting') {
        setNotice('جاري التحويل إلى صفحة تسجيل الدخول بحساب Google...');
        return;
      }
      // App.tsx routes existing providers straight to ProviderDashboard.
      // New accounts remain here on AuthView to complete Provider Registration.
    } catch (err) {
      setError(formatGoogleAuthErrorAr(err, 'popup'));
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  const handleBackFromRegister = async () => {
    setError('');
    setNotice('');
    if (firebaseUser) {
      // Allow user to cancel Google onboarding and switch back to login cleanly
      await signOutUnified();
      setMode('login');
      return;
    }
    setMode('login');
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const trimmedName = fullName.trim();
    if (!isPartsShopFlow) {
      const parts = trimmedName.split(/\s+/).filter(Boolean);
      if (parts.length < 4) {
        setError('من فضلك أدخل الاسم بالكامل رباعياً (4 أسماء على الأقل).');
        return;
      }
    } else if (trimmedName.length < 2) {
      setError('يرجى إدخال الاسم الكامل.');
      return;
    }

    const validPhone = normalizeEgyptianMobile(regPhone);
    if (!validPhone) {
      setError(EGYPT_PHONE_ERROR);
      return;
    }
    if (isAdminLoginIdentifier(validPhone)) {
      setError(CROSS_ROLE_DUPLICATE_ERROR_AR);
      return;
    }

    if (!firebaseUser) {
      if (regPassword.length < 6) {
        setError('كلمة المرور يجب أن تتكون من 6 أحرف أو أرقام على الأقل.');
        return;
      }
      if (regPassword !== regConfirmPassword) {
        setError('كلمتا المرور غير متطابقتين.');
        return;
      }
    }

    if (!isPartsShopFlow) {
      if (!idFrontFile || !idBackFile) {
        setError('يرجى إرفاق صورة البطاقة الشخصية (الوجه الأمامي والوجه الخلفي).');
        return;
      }
      if (!selfieVideoFile) {
        setError('يرجى إرفاق فيديو التحقق من الهوية لاستكمال التسجيل.');
        return;
      }
      if (latitude === null || longitude === null) {
        setError('يرجى الضغط على زر «تفعيل الموقع من الهاتف» لتحديد موقعك بدقة.');
        return;
      }
    }

    setBusy(true);
    try {
      let currentUser = auth.currentUser;
      const phoneKey = normalizePhoneKey(validPhone);

      if (!currentUser) {
        setBusyLabel('جاري إنشاء الحساب...');
        const cred = await createUserWithEmailAndPassword(
          auth,
          phoneToAuthEmail(validPhone),
          regPassword,
        );
        currentUser = cred.user;
      }

      const conflict = await checkCrossRoleAccountConflict({
        phoneKey,
        emailKey: normalizeEmailKey(currentUser.email),
        intendedRole: role,
        currentUid: currentUser.uid,
      });
      if (conflict.conflict) {
        throw new Error(
          conflict.reason === 'other_role'
            ? CROSS_ROLE_DUPLICATE_ERROR_AR
            : 'رقم الهاتف أو البريد الإلكتروني مسجّل مسبقاً بحساب آخر.',
        );
      }

      const taken = await isPhoneReservedByAnotherUser(phoneKey, currentUser.uid);
      if (taken) {
        throw new Error(CROSS_ROLE_DUPLICATE_ERROR_AR);
      }

      if (latitude !== null && longitude !== null && !isInsideEgypt(latitude, longitude)) {
        throw new Error(OUTSIDE_EGYPT_ERROR_AR);
      }

      const selectedSvc = availableServices.find((s) => s.id === specialtyId);
      const specId = selectedSvc?.id || specialtyId || 'plumbing';
      const specName = selectedSvc?.nameAr || 'سباك';

      let idFrontUrl: string | undefined;
      let idBackUrl: string | undefined;
      let selfieVideoUrl: string | undefined;

      if (!isPartsShopFlow && idFrontFile && idBackFile && selfieVideoFile) {
        setBusyLabel('جاري رفع مستندات التحقق بأمان...');
        [idFrontUrl, idBackUrl, selfieVideoUrl] = await Promise.all([
          uploadProviderKycFile(currentUser.uid, idFrontFile, 'id_front'),
          uploadProviderKycFile(currentUser.uid, idBackFile, 'id_back'),
          uploadProviderKycFile(currentUser.uid, selfieVideoFile, 'selfie_video'),
        ]);
      }

      setBusyLabel('جاري حفظ البيانات وإصدار الكود...');
      if (!isPartsShopFlow && existingProfile && !existingProfile.hasProviderAccount) {
        if (existingProfile.primaryRole === 'client') {
          throw new Error(CROSS_ROLE_DUPLICATE_ERROR_AR);
        }
        await activateProviderAccountForExistingUser(
          existingProfile,
          specId,
          specName,
          workplace.trim() || district,
          bio.trim(),
          {
            displayName: trimmedName,
            governorate: gov,
            city,
            district,
            idFrontUrl,
            idBackUrl,
            selfieVideoUrl,
            latitude: latitude ?? undefined,
            longitude: longitude ?? undefined,
          },
        );
        onProfileCompleted({
          ...existingProfile,
          displayName: trimmedName,
          governorate: gov,
          city,
          district,
          primaryRole: existingProfile.primaryRole === 'admin' ? 'admin' : 'provider',
          hasProviderAccount: true,
        });
      } else {
        const profile = await completeUserRegistration({
          displayName: trimmedName,
          phone: validPhone,
          primaryRole: role,
          governorate: gov,
          city,
          district,
          specialtyId: specId,
          specialtyName: specName,
          workplace: workplace.trim() || district,
          bio: bio.trim(),
          idFrontUrl,
          idBackUrl,
          selfieVideoUrl,
          latitude: latitude ?? undefined,
          longitude: longitude ?? undefined,
          shopName: shopName.trim() || trimmedName,
          partsSummary: partsSummary.trim(),
          businessPhone: validPhone,
        });
        onProfileCompleted(profile);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : '';
      if (code === 'auth/email-already-in-use') {
        setError(CROSS_ROLE_DUPLICATE_ERROR_AR);
      } else if (
        msg.includes(CROSS_ROLE_DUPLICATE_ERROR_AR) ||
        msg.includes(OUTSIDE_EGYPT_ERROR_AR) ||
        msg.includes('رقم الهاتف مسجّل مسبقاً') ||
        msg.includes(EGYPT_PHONE_ERROR) ||
        msg.includes('ميجابايت')
      ) {
        setError(msg);
      } else {
        setError(formatFirestoreErrorAr(err));
      }
    } finally {
      setBusy(false);
      setBusyLabel('');
    }
  };

  // =========================================================================
  // LOGIN SCREEN (Exact Match to Attached Provider Login Mockup)
  // =========================================================================
  if (mode === 'login' && !firebaseUser) {
    return (
      <div
        dir="rtl"
        className="relative min-h-screen w-full overflow-x-hidden flex flex-col justify-between bg-gradient-to-b from-[#F4F9FF] via-[#FFFFFF] to-[#F5FAFF]"
      >
        {/* Top-Left Curved Blue Swooshes */}
        <svg
          viewBox="0 0 430 190"
          preserveAspectRatio="none"
          className="pointer-events-none absolute top-0 left-0 w-full h-[180px] z-0"
          aria-hidden="true"
        >
          <path d="M0 0 H210 C120 35 65 95 0 185 Z" fill="#E3F0FF" opacity="0.7" />
          <path d="M0 0 H145 C82 32 42 78 0 138 Z" fill="url(#providerTopGrad)" />
          <defs>
            <linearGradient id="providerTopGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0055CC" />
              <stop offset="100%" stopColor="#007BFF" />
            </linearGradient>
          </defs>
        </svg>

        {/* Subtle right-side ambient arc matching mockup */}
        <div
          className="pointer-events-none fixed top-[150px] -right-24 w-64 h-64 rounded-full bg-[#E5F1FF]/55 blur-2xl z-0"
          aria-hidden="true"
        />

        {/* Circular White-Outlined Back Button (Top-Left matching mockup) */}
        <button
          type="button"
          onClick={onBack}
          aria-label="العودة لاختيار نوع المستخدم"
          className="fixed top-4 left-4 z-30 w-12 h-12 rounded-full border-2 border-white bg-[#005DD4]/55 text-white flex items-center justify-center shadow-md hover:bg-[#004EB8] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-6 h-6" />
        </button>

        {/* Main Centered Content */}
        <main className="relative z-10 flex-1 flex flex-col items-center justify-start w-full max-w-[430px] mx-auto px-6 pt-7 pb-6">
          <BsouhoolaLogoHeader />

          {/* Soft Light-Blue Rounded Header Card */}
          <div className="w-full mt-5 rounded-[28px] bg-[#DCEBFF] px-6 py-5 text-center shadow-[0_2px_10px_rgba(0,82,204,0.06)]">
            <h1 className="text-[30px] sm:text-[32px] font-bold text-[#092C6A] leading-tight">
              تسجيل الدخول
            </h1>
            <p className="text-[19px] sm:text-[20px] font-medium text-[#1F407A] mt-1">
              {isAdminLoginFlow
                ? 'لوحة الإدارة الرئيسية'
                : isPartsShopFlow
                  ? 'لمحلات قطع الغيار'
                  : 'لمقدمي الخدمة'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="w-full mt-4 p-3.5 rounded-2xl bg-[#FDF2F2] border border-[#E6B8B8] text-[#8B2626] text-xs font-medium leading-relaxed text-right"
            >
              {error}
            </div>
          )}

          {notice && (
            <div className="w-full mt-4 p-3.5 rounded-2xl bg-[#EEFBF3] border border-[#B2E2C4] text-[#0C6A36] text-xs font-medium leading-relaxed text-right">
              {notice}
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handlePhoneLogin} className="w-full mt-6 space-y-4">
            {/* Phone Pill Input (NO +20) */}
            <div className="w-full h-[62px] rounded-full border-[1.5px] border-[#0066E8] bg-white px-5 flex items-center gap-3 shadow-[0_2px_8px_rgba(0,102,232,0.06)] focus-within:ring-2 focus-within:ring-[#0066E8]/25">
              <Smartphone className="w-6 h-6 text-[#0066E8] shrink-0" strokeWidth={2} />
              <input
                type="text"
                inputMode="text"
                autoCapitalize="none"
                autoCorrect="off"
                required
                dir="rtl"
                value={loginPhone}
                onChange={(e) => {
                  setLoginPhone(e.target.value);
                  if (error) setError('');
                }}
                placeholder={
                  isAdminLoginFlow
                    ? 'رقم هاتف الإدارة أو البريد الإلكتروني'
                    : 'رقم الموبايل أو البريد الإلكتروني'
                }
                aria-label="رقم الموبايل أو البريد الإلكتروني"
                className="flex-1 min-w-0 bg-transparent text-[#0B2D6E] placeholder:text-[#667891] text-[15px] sm:text-[16px] font-medium outline-none text-right"
              />
            </div>

            {/* Password Pill Input with Show/Hide Toggle */}
            <div className="w-full h-[62px] rounded-full border-[1.5px] border-[#0066E8] bg-white px-5 flex items-center gap-3 shadow-[0_2px_8px_rgba(0,102,232,0.06)] focus-within:ring-2 focus-within:ring-[#0066E8]/25">
              <Lock className="w-6 h-6 text-[#0066E8] shrink-0" strokeWidth={2} />
              <input
                type={showLoginPass ? 'text' : 'password'}
                required
                dir="rtl"
                value={loginPassword}
                onChange={(e) => {
                  setLoginPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="كلمة المرور"
                aria-label="كلمة المرور"
                className="flex-1 min-w-0 bg-transparent text-[#0B2D6E] placeholder:text-[#667891] text-[17px] font-medium outline-none text-right"
              />
              <button
                type="button"
                onClick={() => setShowLoginPass((v) => !v)}
                aria-label={showLoginPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                className="text-[#0066E8] hover:text-[#004EB8] p-1 cursor-pointer shrink-0"
              >
                {showLoginPass ? <EyeOff className="w-6 h-6" /> : <Eye className="w-6 h-6" />}
              </button>
            </div>

            {/* Primary Login Button */}
            <button
              type="submit"
              disabled={busy}
              className="w-full h-[58px] rounded-full bg-gradient-to-b from-[#0A7CFF] to-[#0055C8] text-white text-[22px] font-bold shadow-[0_8px_18px_-5px_rgba(0,95,214,0.55)] hover:from-[#006FEE] hover:to-[#004CB3] active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-65 cursor-pointer"
            >
              {busy && busyLabel === 'جاري تسجيل الدخول...' ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>جاري الدخول...</span>
                </>
              ) : (
                <span>تسجيل الدخول</span>
              )}
            </button>
          </form>

          {/* Divider with أو */}
          <div className="w-full my-5 flex items-center gap-4">
            <span className="flex-1 h-[1.5px] bg-[#0066E8]/70 rounded-full" />
            <span className="text-[19px] font-medium text-[#16346B] shrink-0">أو</span>
            <span className="flex-1 h-[1.5px] bg-[#0066E8]/70 rounded-full" />
          </div>

          {/* Action Buttons */}
          <div className="w-full space-y-3.5">
            {/* Google Sign-In Button (No SMS / OTP) */}
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleSignIn}
              className="w-full h-[54px] rounded-full border-[1.5px] border-[#0066E8] bg-white text-[#142F5E] text-[18px] font-semibold shadow-[0_2px_8px_rgba(0,102,232,0.06)] hover:bg-[#F0F7FF] active:scale-[0.99] transition-all flex items-center justify-center gap-2.5 disabled:opacity-65 cursor-pointer"
            >
              <CircleUserRound className="w-6 h-6 text-[#0066E8] shrink-0" />
              <span>الدخول بحساب Google</span>
            </button>

            {/* Create New Provider Account Button (hidden on admin login mode) */}
            {!isAdminLoginFlow && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setError('');
                  setNotice('');
                  setMode('register');
                }}
                className="w-full h-[54px] rounded-full border-[1.5px] border-[#0066E8] bg-white text-[#142F5E] text-[18px] font-semibold shadow-[0_2px_8px_rgba(0,102,232,0.06)] hover:bg-[#F0F7FF] active:scale-[0.99] transition-all flex items-center justify-center gap-2.5 disabled:opacity-65 cursor-pointer"
              >
                <UserPlus className="w-6 h-6 text-[#0066E8] shrink-0" />
                <span>
                  {isPartsShopFlow ? 'إنشاء حساب محل جديد' : 'إنشاء حساب مقدم خدمة جديد'}
                </span>
              </button>
            )}
          </div>
        </main>

        {/* Bottom City Skyline Strip (Exact match to mockup bottom edge) */}
        <div className="relative z-0 w-full mt-2 pointer-events-none select-none overflow-hidden">
          <img
            src="/assets/welcome/city_skyline.png"
            alt=""
            className="w-full h-[78px] sm:h-[96px] object-cover object-top"
          />
        </div>
      </div>
    );
  }

  // =========================================================================
  // NEW PROVIDER (OR PARTS SHOP) REGISTRATION & KYC SCREEN
  // =========================================================================
  return (
    <div
      dir="rtl"
      className="relative min-h-screen w-full overflow-x-hidden flex flex-col justify-between bg-gradient-to-b from-[#F4F9FF] via-white to-[#F2F8FF]"
    >
      {/* Top-Left Curved Blue Header Accent */}
      <svg
        viewBox="0 0 430 160"
        preserveAspectRatio="none"
        className="pointer-events-none absolute top-0 left-0 w-full h-[145px] z-0"
        aria-hidden="true"
      >
        <path d="M0 0 H185 C105 32 55 82 0 155 Z" fill="#E3F0FF" opacity="0.7" />
        <path d="M0 0 H130 C72 28 38 72 0 122 Z" fill="#0066E8" />
      </svg>

      {/* Back Button */}
      <button
        type="button"
        onClick={handleBackFromRegister}
        aria-label="العودة لتسجيل الدخول"
        className="fixed top-4 left-4 z-30 w-11 h-11 rounded-full border-2 border-white bg-[#005DD4]/60 text-white flex items-center justify-center shadow-md hover:bg-[#004EB8] transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-5 h-5" />
      </button>

      <main className="relative z-10 w-full max-w-2xl mx-auto px-4 sm:px-6 pt-6 pb-10">
        <BsouhoolaLogoHeader />

        <div className="mt-4 rounded-[26px] bg-[#DCEBFF] px-5 py-4 text-center">
          <div className="inline-flex items-center justify-center gap-2 text-[#092C6A] font-extrabold text-xl sm:text-2xl">
            {isPartsShopFlow ? <Store className="w-6 h-6 text-[#0066E8]" /> : <Wrench className="w-6 h-6 text-[#0066E8]" />}
            <span>
              {firebaseUser
                ? isPartsShopFlow
                  ? 'استكمال بيانات محل قطع الغيار'
                  : 'استكمال بيانات مقدم الخدمة'
                : isPartsShopFlow
                  ? 'إنشاء حساب محل قطع غيار'
                  : 'إنشاء حساب مقدم خدمة جديد'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#1F407A] mt-1 font-medium">
            {firebaseUser
              ? `تم التحقق عبر Google (${firebaseUser.email || ''}) — يرجى استكمال البيانات المطلوبة للتفعيل.`
              : 'سيتم مراجعة طلبك من الإدارة قبل تفعيل استقبال طلبات العملاء.'}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 p-3.5 rounded-2xl bg-[#FDF2F2] border border-[#E6B8B8] text-[#8B2626] text-xs sm:text-sm font-medium leading-relaxed"
          >
            {error}
          </div>
        )}
        {notice && (
          <div className="mt-4 p-3.5 rounded-2xl bg-[#EEFBF3] border border-[#B2E2C4] text-[#0C6A36] text-xs sm:text-sm font-medium leading-relaxed">
            {notice}
          </div>
        )}

        <form
          onSubmit={handleRegisterSubmit}
          className="mt-5 bg-white border border-[#CBE0FF] rounded-[28px] p-5 sm:p-7 shadow-[0_8px_30px_-14px_rgba(0,82,204,0.18)] space-y-5"
        >
          {/* Full 4-part Name & Phone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold text-[#0B2D6E] mb-1.5">
                {isPartsShopFlow ? 'الاسم بالكامل *' : 'الاسم بالكامل رباعي *'}
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={isPartsShopFlow ? 'مثال: أحمد محمود علي' : 'مثال: أحمد محمود علي حسن'}
                className="w-full h-[50px] px-4 rounded-2xl bg-[#F7FAFF] border border-[#A8C9FA] text-[#0B2D6E] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#0066E8]/25 focus:border-[#0066E8]"
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-[#0B2D6E] mb-1.5">
                رقم الهاتف المصري *
              </label>
              <div className="h-[50px] px-3.5 rounded-2xl bg-[#F7FAFF] border border-[#A8C9FA] flex items-center gap-2 focus-within:ring-2 focus-within:ring-[#0066E8]/25 focus-within:border-[#0066E8]">
                <Smartphone className="w-4 h-4 text-[#0066E8] shrink-0" />
                <input
                  type="tel"
                  inputMode="tel"
                  required
                  dir="rtl"
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="010 / 011 / 012 / 015"
                  className="flex-1 min-w-0 bg-transparent text-[#0B2D6E] text-sm font-medium outline-none text-right"
                />
              </div>
            </div>
          </div>

          {/* Password fields (phone signup only; skipped for Google users) */}
          {!firebaseUser && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-[#0B2D6E] mb-1.5">
                  كلمة المرور *
                </label>
                <div className="h-[50px] px-3.5 rounded-2xl bg-[#F7FAFF] border border-[#A8C9FA] flex items-center gap-2 focus-within:ring-2 focus-within:ring-[#0066E8]/25 focus-within:border-[#0066E8]">
                  <Lock className="w-4 h-4 text-[#0066E8] shrink-0" />
                  <input
                    type={showRegPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="6 أحرف أو أرقام على الأقل"
                    className="flex-1 min-w-0 bg-transparent text-[#0B2D6E] text-sm font-medium outline-none text-right"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPass((v) => !v)}
                    className="text-[#0066E8] p-1 cursor-pointer"
                    aria-label={showRegPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  >
                    {showRegPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-[#0B2D6E] mb-1.5">
                  تأكيد كلمة المرور *
                </label>
                <div className="h-[50px] px-3.5 rounded-2xl bg-[#F7FAFF] border border-[#A8C9FA] flex items-center gap-2 focus-within:ring-2 focus-within:ring-[#0066E8]/25 focus-within:border-[#0066E8]">
                  <Lock className="w-4 h-4 text-[#0066E8] shrink-0" />
                  <input
                    type={showRegConfirmPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="أعد إدخال كلمة المرور"
                    className="flex-1 min-w-0 bg-transparent text-[#0B2D6E] text-sm font-medium outline-none text-right"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegConfirmPass((v) => !v)}
                    className="text-[#0066E8] p-1 cursor-pointer"
                    aria-label={showRegConfirmPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  >
                    {showRegConfirmPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* GPS Location Only (No manual governorate/city/district selectors) */}
          <div className="pt-3 border-t border-[#E6F0FF] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-sm font-bold text-[#0B2D6E]">
                <MapPin className="w-4 h-4 text-[#0066E8]" />
                <span>تحديد الموقع عبر الهاتف (GPS)</span>
              </div>

              <button
                type="button"
                data-testid="provider-reg-gps-btn"
                onClick={handleActivateGps}
                disabled={gpsBusy}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                  latitude !== null && longitude !== null
                    ? 'bg-[#008C3F] text-white'
                    : 'bg-[#DCEBFF] text-[#0052CC] hover:bg-[#CBE0FF]'
                }`}
              >
                {gpsBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : latitude !== null && longitude !== null ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <Navigation className="w-3.5 h-3.5" />
                )}
                <span>
                  {latitude !== null && longitude !== null
                    ? 'تم تحديد الموقع عبر GPS ✓'
                    : isPartsShopFlow
                      ? 'تفعيل الموقع من الهاتف (اختياري)'
                      : 'تفعيل الموقع من الهاتف *'}
                </span>
              </button>
            </div>

            {latitude !== null && longitude !== null ? (
              <p className="text-[11px] text-[#0C6A36] font-mono-tabular">
                إحداثيات الموقع المفعّلة: {latitude.toFixed(5)} , {longitude.toFixed(5)}
              </p>
            ) : (
              <p className="text-[11px] text-[#4C658C] leading-relaxed">
                يعتمد التطبيق على GPS الهاتف تلقائياً لعرض طلبات العملاء القريبين منك حسب تخصصك والمسافة بالكيلومتر — بدون إدخال المحافظة أو المدينة يدوياً.
              </p>
            )}
          </div>

          {/* Specialty Selection */}
          <div className="pt-3 border-t border-[#E6F0FF] space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-[#0B2D6E] mb-1.5">
                  اختر التخصص *
                </label>
                <select
                  value={specialtyId}
                  onChange={(e) => setSpecialtyId(e.target.value)}
                  className="w-full h-[50px] px-3.5 rounded-2xl bg-[#F7FAFF] border border-[#A8C9FA] text-[#0B2D6E] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#0066E8]/25 focus:border-[#0066E8]"
                >
                  {availableServices.map((s) => (
                    <option key={s.id} value={s.id}>{s.nameAr}</option>
                  ))}
                </select>
              </div>

              {isPartsShopFlow ? (
                <div>
                  <label className="block text-sm font-bold text-[#0B2D6E] mb-1.5">
                    اسم محل قطع الغيار *
                  </label>
                  <input
                    type="text"
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="مثال: النور لقطع الغيار"
                    className="w-full h-[50px] px-4 rounded-2xl bg-[#F7FAFF] border border-[#A8C9FA] text-[#0B2D6E] text-sm"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-bold text-[#0B2D6E] mb-1.5">
                    مكان العمل أو نطاق التغطية
                  </label>
                  <input
                    type="text"
                    value={workplace}
                    onChange={(e) => setWorkplace(e.target.value)}
                    placeholder="مثال: ورشة السلام / مدينة نصر والمناطق المجاورة"
                    className="w-full h-[50px] px-4 rounded-2xl bg-[#F7FAFF] border border-[#A8C9FA] text-[#0B2D6E] text-sm"
                  />
                </div>
              )}
            </div>

            {isPartsShopFlow && (
              <div>
                <label className="block text-sm font-bold text-[#0B2D6E] mb-1.5">
                  نبذة عن قطع الغيار المتوفرة
                </label>
                <textarea
                  rows={2}
                  value={partsSummary}
                  onChange={(e) => setPartsSummary(e.target.value)}
                  placeholder="مواسير، خلاطات، قطع غيار أجهزة منزلية..."
                  className="w-full px-4 py-3 rounded-2xl bg-[#F7FAFF] border border-[#A8C9FA] text-[#0B2D6E] text-sm"
                />
              </div>
            )}
          </div>

          {/* Identity Verification Uploads (National ID Front & Back + Video) */}
          {!isPartsShopFlow && (
            <div className="pt-3 border-t border-[#E6F0FF] space-y-3.5">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#0B2D6E]">
                <IdCard className="w-4 h-4 text-[#0066E8]" />
                <span>توثيق الهوية (مراجعة الإدارة قبل التفعيل)</span>
              </div>
              <p className="text-[11px] text-[#4C658C] leading-relaxed">
                مستنداتك محفوظة بسرية تامة ولا يطّلع عليها سوى إدارة المنصة فقط لاعتماد حسابك.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* National ID Front */}
                <div>
                  <input
                    ref={idFrontInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleSelectImage(e.target.files?.[0] || null, 'front')}
                  />
                  <button
                    type="button"
                    onClick={() => idFrontInputRef.current?.click()}
                    className={`w-full min-h-[120px] rounded-2xl border-2 border-dashed p-3 flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer overflow-hidden ${
                      idFrontPreview
                        ? 'border-[#008C3F] bg-[#F2FBF6]'
                        : 'border-[#7FB1F7] bg-[#F7FAFF] hover:bg-[#ECF4FF]'
                    }`}
                  >
                    {idFrontPreview ? (
                      <>
                        <img
                          src={idFrontPreview}
                          alt="الوجه الأمامي للبطاقة"
                          className="w-full h-24 object-cover rounded-xl"
                        />
                        <span className="text-[11px] font-bold text-[#008C3F]">
                          تم إرفاق الوجه الأمامي (اضغط للتغيير)
                        </span>
                      </>
                    ) : (
                      <>
                        <Camera className="w-7 h-7 text-[#0066E8]" />
                        <span className="text-xs font-bold text-[#0B2D6E]">
                          صورة البطاقة الشخصية (وجه) *
                        </span>
                        <span className="text-[10px] text-[#5D7599]">JPG / PNG – بحد أقصى 10 MB</span>
                      </>
                    )}
                  </button>
                </div>

                {/* National ID Back */}
                <div>
                  <input
                    ref={idBackInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleSelectImage(e.target.files?.[0] || null, 'back')}
                  />
                  <button
                    type="button"
                    onClick={() => idBackInputRef.current?.click()}
                    className={`w-full min-h-[120px] rounded-2xl border-2 border-dashed p-3 flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer overflow-hidden ${
                      idBackPreview
                        ? 'border-[#008C3F] bg-[#F2FBF6]'
                        : 'border-[#7FB1F7] bg-[#F7FAFF] hover:bg-[#ECF4FF]'
                    }`}
                  >
                    {idBackPreview ? (
                      <>
                        <img
                          src={idBackPreview}
                          alt="الوجه الخلفي للبطاقة"
                          className="w-full h-24 object-cover rounded-xl"
                        />
                        <span className="text-[11px] font-bold text-[#008C3F]">
                          تم إرفاق الوجه الخلفي (اضغط للتغيير)
                        </span>
                      </>
                    ) : (
                      <>
                        <Camera className="w-7 h-7 text-[#0066E8]" />
                        <span className="text-xs font-bold text-[#0B2D6E]">
                          صورة البطاقة الشخصية (ظهر) *
                        </span>
                        <span className="text-[10px] text-[#5D7599]">JPG / PNG – بحد أقصى 10 MB</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Identity Verification Video */}
              <div>
                <input
                  ref={selfieVideoInputRef}
                  type="file"
                  accept="video/*"
                  capture="user"
                  className="hidden"
                  onChange={(e) => handleSelectVideo(e.target.files?.[0] || null)}
                />
                <button
                  type="button"
                  onClick={() => selfieVideoInputRef.current?.click()}
                  className={`w-full min-h-[104px] rounded-2xl border-2 border-dashed p-3.5 flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer ${
                    selfieVideoPreview
                      ? 'border-[#008C3F] bg-[#F2FBF6]'
                      : 'border-[#7FB1F7] bg-[#F7FAFF] hover:bg-[#ECF4FF]'
                  }`}
                >
                  {selfieVideoPreview ? (
                    <>
                      <video
                        src={selfieVideoPreview}
                        controls
                        className="w-full max-h-40 rounded-xl bg-black"
                        onClick={(e) => e.stopPropagation()}
                      />
                      <span className="text-[11px] font-bold text-[#008C3F]">
                        تم إرفاق فيديو التحقق من الهوية ({selfieVideoFile?.name}) — اضغط للتغيير
                      </span>
                    </>
                  ) : (
                    <>
                      <FileVideo className="w-7 h-7 text-[#0066E8]" />
                      <span className="text-xs font-bold text-[#0B2D6E]">
                        فيديو التحقق من الهوية *
                      </span>
                      <span className="text-[10px] text-[#5D7599]">
                        صوّر فيديو قصير يوضح وجهك للتحقق من الهوية (بحد أقصى 40 MB)
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Optional Bio */}
          {!isPartsShopFlow && (
            <div>
              <label className="block text-sm font-bold text-[#0B2D6E] mb-1.5">
                نبذة مختصرة عن خبرتك (اختياري)
              </label>
              <textarea
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="اكتب نبذة قصيرة عن أعمالك السابقة أو شهاداتك..."
                className="w-full px-4 py-2.5 rounded-2xl bg-[#F7FAFF] border border-[#A8C9FA] text-[#0B2D6E] text-sm focus:outline-none focus:ring-2 focus:ring-[#0066E8]/25"
              />
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={busy}
            className="w-full h-[56px] rounded-full bg-gradient-to-b from-[#0A7CFF] to-[#0055C8] text-white text-lg font-bold shadow-[0_8px_18px_-5px_rgba(0,95,214,0.55)] hover:from-[#006FEE] hover:to-[#004CB3] active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-65 cursor-pointer"
          >
            {busy ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>{busyLabel || 'جاري الحفظ...'}</span>
              </>
            ) : (
              <span>
                {isPartsShopFlow
                  ? 'إرسال طلب إنشاء حساب المحل'
                  : 'إرسال طلب الانضمام كمقدم خدمة'}
              </span>
            )}
          </button>

          {!firebaseUser && (
            <button
              type="button"
              onClick={() => {
                setError('');
                setMode('login');
              }}
              className="w-full py-2 text-sm font-semibold text-[#0066E8] hover:text-[#004CB8] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>لديك حساب بالفعل؟ العودة لتسجيل الدخول</span>
            </button>
          )}
        </form>
      </main>

      <div className="relative z-0 w-full pointer-events-none select-none overflow-hidden">
        <img
          src="/assets/welcome/city_skyline.png"
          alt=""
          className="w-full h-[70px] sm:h-[88px] object-cover object-top"
        />
      </div>

      <PermissionPromptModal
        kind={permissionPrompt}
        onCancel={() => setPermissionPrompt(null)}
        onConfirm={() => {
          const kind = permissionPrompt;
          setPermissionPrompt(null);
          if (kind === 'location') {
            executeGpsCapture();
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
                executeGpsCapture();
              }
            : undefined
        }
      />
    </div>
  );
};
