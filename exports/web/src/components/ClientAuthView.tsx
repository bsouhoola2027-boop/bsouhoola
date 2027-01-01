import React, { useEffect, useRef, useState } from 'react';
import {
  ConfirmationResult,
  createUserWithEmailAndPassword,
  RecaptchaVerifier,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  updateProfile,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  Eye,
  EyeOff,
  HelpCircle,
  ImagePlus,
  Lock,
  LogIn,
  Phone,
  RefreshCw,
  Trash2,
  User as UserIcon,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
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
  checkCrossRoleAccountConflict,
  completeUserRegistration,
  formatE164Phone,
  normalizeEmailKey,
  normalizePhoneKey,
  phoneToAuthEmail,
  uploadUserAvatar,
} from '../lib/db';
import {
  EGYPT_PHONE_ERROR,
  normalizeEgyptianMobile,
  toLocalEgyptianDisplay,
} from '../lib/phone';
import { CROSS_ROLE_DUPLICATE_ERROR_AR, type UserProfile } from '../types';
import { PermissionPromptModal, type PermissionKind } from './PermissionPromptModal';

interface ClientAuthViewProps {
  firebaseUser: FirebaseUser | null;
  existingProfile: UserProfile | null;
  externalAuthError?: string;
  onClearExternalAuthError?: () => void;
  onBack: () => void;
  onProfileCompleted: (profile: UserProfile) => void;
}

const GoogleGIcon: React.FC = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

export const ClientAuthView: React.FC<ClientAuthViewProps> = ({
  firebaseUser,
  existingProfile,
  externalAuthError,
  onClearExternalAuthError,
  onBack,
  onProfileCompleted,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [phoneInput, setPhoneInput] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState(firebaseUser?.displayName || '');
  const [showPass, setShowPass] = useState(false);

  // Location is captured automatically via phone GPS on-demand inside the app (no manual entry)
  const gov = existingProfile?.governorate || 'مصر';
  const city = existingProfile?.city || 'GPS';
  const district = existingProfile?.district || 'GPS';

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Modals
  const [showForgot, setShowForgot] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [forgotTab, setForgotTab] = useState<'sms' | 'email'>('sms');
  const [forgotPhone, setForgotPhone] = useState('');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotConfirm, setForgotConfirm] = useState<ConfirmationResult | null>(null);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  // Optional profile photo state (never required to finish registration)
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [avatarSkippedGoogle, setAvatarSkippedGoogle] = useState(false);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [permissionPrompt, setPermissionPrompt] = useState<{
    kind: PermissionKind;
    action: () => void;
  } | null>(null);
  const avatarCameraInputRef = useRef<HTMLInputElement | null>(null);
  const avatarGalleryInputRef = useRef<HTMLInputElement | null>(null);

  // Images fallback state
  const [familyErr, setFamilyErr] = useState(false);
  const [bannerErr, setBannerErr] = useState(false);

  // True when user signed in via Google (or auth) and STILL MUST provide their phone number before entering the app
  const needsMandatoryPhone =
    Boolean(firebaseUser) &&
    (!existingProfile || !existingProfile.phone || existingProfile.phone.trim().length < 8);

  useEffect(() => {
    if (externalAuthError) {
      setError(externalAuthError);
      onClearExternalAuthError?.();
    }
  }, [externalAuthError, onClearExternalAuthError]);

  useEffect(() => {
    if (firebaseUser?.displayName && !fullName) {
      setFullName(firebaseUser.displayName);
    }
    if (firebaseUser?.phoneNumber && !phoneInput) {
      setPhoneInput(toLocalEgyptianDisplay(firebaseUser.phoneNumber));
    }
  }, [firebaseUser, fullName, phoneInput]);

  useEffect(() => {
    return () => {
      if (recaptchaRef.current) {
        recaptchaRef.current.clear();
        recaptchaRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) {
        URL.revokeObjectURL(avatarPreviewUrl);
      }
    };
  }, [avatarPreviewUrl]);

  const handleAvatarFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('يرجى اختيار ملف صورة صالح (JPG أو PNG أو WebP).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('حجم الصورة كبير جداً. الحد الأقصى قبل الضغط هو 15 ميجابايت.');
      return;
    }
    setError('');
    if (avatarPreviewUrl) {
      URL.revokeObjectURL(avatarPreviewUrl);
    }
    setAvatarFile(file);
    setAvatarPreviewUrl(URL.createObjectURL(file));
    setAvatarSkippedGoogle(false);
    setAvatarLoadError(false);
  };

  const handleRemoveSelectedAvatar = () => {
    if (avatarPreviewUrl) {
      URL.revokeObjectURL(avatarPreviewUrl);
    }
    setAvatarFile(null);
    setAvatarPreviewUrl(null);
    setAvatarSkippedGoogle(true);
    setAvatarLoadError(false);
  };

  const displayAvatarUrl =
    avatarPreviewUrl ||
    (needsMandatoryPhone && !avatarSkippedGoogle && firebaseUser?.photoURL ? firebaseUser.photoURL : null);
  const avatarInitial =
    (fullName.trim() || firebaseUser?.displayName?.trim() || 'ع').charAt(0).toUpperCase() || 'ع';

  const renderOptionalAvatarPicker = () => (
    <div className="flex items-center gap-3.5 rounded-2xl bg-[#F4F9FF] border border-[#CBE0FF] p-3">
      <div className="w-16 h-16 rounded-full border-2 border-[#6BB4FF] p-[2px] bg-white shrink-0 shadow-sm">
        <div className="w-full h-full rounded-full overflow-hidden bg-gradient-to-br from-[#0A7AF0] to-[#0B8F20] flex items-center justify-center">
          {displayAvatarUrl && !avatarLoadError ? (
            <img
              src={displayAvatarUrl}
              alt="معاينة الصورة الشخصية"
              referrerPolicy="no-referrer"
              onError={() => setAvatarLoadError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="font-display font-extrabold text-white text-xl">
              {avatarInitial}
            </span>
          )}
        </div>
      </div>

      <div className="flex-1 min-w-0 space-y-2">
        <p className="text-xs font-extrabold text-[#073486]">
          صورة شخصية <span className="font-bold text-[#5C7AA3]">(اختيارية)</span>
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            data-testid="register-avatar-camera-btn"
            onClick={() =>
              setPermissionPrompt({
                kind: 'camera',
                action: () => avatarCameraInputRef.current?.click(),
              })
            }
            className="min-h-[34px] px-2.5 rounded-full bg-white border border-[#6BB4FF] text-[#073486] text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#EAF3FF] cursor-pointer disabled:opacity-60"
          >
            <Camera className="w-3.5 h-3.5 text-[#0060DF]" />
            الكاميرا
          </button>
          <button
            type="button"
            disabled={busy}
            data-testid="register-avatar-gallery-btn"
            onClick={() =>
              setPermissionPrompt({
                kind: 'files',
                action: () => avatarGalleryInputRef.current?.click(),
              })
            }
            className="min-h-[34px] px-2.5 rounded-full bg-white border border-[#6BB4FF] text-[#073486] text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#EAF3FF] cursor-pointer disabled:opacity-60"
          >
            <ImagePlus className="w-3.5 h-3.5 text-[#0060DF]" />
            المعرض
          </button>
          {displayAvatarUrl && (
            <button
              type="button"
              disabled={busy}
              data-testid="register-avatar-remove-btn"
              onClick={handleRemoveSelectedAvatar}
              className="min-h-[34px] px-2.5 rounded-full bg-[#FFF1F2] border border-[#F4B4BB] text-[#9F1239] text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#FFE4E6] cursor-pointer disabled:opacity-60"
            >
              <Trash2 className="w-3 h-3" />
              إزالة
            </button>
          )}
        </div>
      </div>
    </div>
  );

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const target = resolveLoginAuthTarget(phoneInput);
    if (!target) {
      setError('يرجى إدخال رقم موبايل مصري صحيح (11 رقماً) أو البريد الإلكتروني للإدارة.');
      return;
    }
    if (!password || password.length < 6) {
      setError('يرجى إدخال الرقم السري (6 أحرف أو أرقام على الأقل).');
      return;
    }
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, target.authEmail, password);
      if (!target.isAdminIdentifier && target.phone) {
        const conflict = await checkCrossRoleAccountConflict({
          phoneKey: normalizePhoneKey(target.phone),
          intendedRole: 'client',
          currentUid: auth.currentUser?.uid,
        });
        if (conflict.conflict && conflict.reason === 'other_role') {
          await signOutUnified();
          setError(CROSS_ROLE_DUPLICATE_ERROR_AR);
        }
      }
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (fullName.trim().length < 2) {
      setError('يرجى إدخال الاسم بالكامل.');
      return;
    }
    const validPhone = normalizeEgyptianMobile(phoneInput);
    if (!validPhone) {
      setError(EGYPT_PHONE_ERROR);
      return;
    }
    if (isAdminLoginIdentifier(validPhone)) {
      setError(CROSS_ROLE_DUPLICATE_ERROR_AR);
      return;
    }
    if (password.length < 6) {
      setError('كلمة المرور يجب أن تكون 6 أحرف أو أرقام على الأقل.');
      return;
    }
    if (password !== confirmPassword) {
      setError('كلمة المرور وتأكيد كلمة المرور غير متطابقتين.');
      return;
    }

    setBusy(true);
    try {
      const authEmail = phoneToAuthEmail(validPhone);
      const cred = await createUserWithEmailAndPassword(auth, authEmail, password);
      await updateProfile(cred.user, { displayName: fullName.trim() });
      let uploadedPhotoUrl: string | undefined;
      if (avatarFile) {
        try {
          uploadedPhotoUrl = await uploadUserAvatar(cred.user.uid, avatarFile);
        } catch (photoErr) {
          console.warn('Optional avatar upload skipped during registration:', photoErr);
        }
      }
      const profile = await completeUserRegistration({
        displayName: fullName.trim(),
        phone: validPhone,
        photoUrl: uploadedPhotoUrl,
        primaryRole: 'client',
        governorate: gov,
        city,
        district,
      });
      onProfileCompleted(profile);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : '';
      if (code === 'auth/email-already-in-use') {
        setError(CROSS_ROLE_DUPLICATE_ERROR_AR);
      } else if (
        msg.includes(CROSS_ROLE_DUPLICATE_ERROR_AR) ||
        msg.includes('رقم الهاتف مسجّل مسبقاً') ||
        msg.includes(EGYPT_PHONE_ERROR)
      ) {
        setError(msg);
      } else {
        setError(formatFirestoreErrorAr(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const outcome = await signInWithGoogleUnified('client');
      if (outcome.status === 'redirecting') {
        setNotice('جاري التحويل إلى صفحة تسجيل الدخول بحساب Google...');
        return;
      }
      // App.tsx listener updates existingProfile; if phone is missing, needsMandatoryPhone activates immediately.
    } catch (err) {
      setError(formatGoogleAuthErrorAr(err, 'popup'));
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteGooglePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!firebaseUser) return;
    const cleanName = fullName.trim() || firebaseUser.displayName || '';
    if (cleanName.length < 2) {
      setError('يرجى إدخال الاسم بالكامل.');
      return;
    }
    const validPhone = normalizeEgyptianMobile(phoneInput);
    if (!validPhone) {
      setError(EGYPT_PHONE_ERROR);
      return;
    }
    if (isAdminLoginIdentifier(validPhone) && firebaseUser.email?.toLowerCase() !== ADMIN_EMAIL) {
      setError(CROSS_ROLE_DUPLICATE_ERROR_AR);
      return;
    }

    setBusy(true);
    try {
      const conflict = await checkCrossRoleAccountConflict({
        phoneKey: normalizePhoneKey(validPhone),
        emailKey: normalizeEmailKey(firebaseUser.email),
        intendedRole: 'client',
        currentUid: firebaseUser.uid,
      });
      if (conflict.conflict) {
        setError(
          conflict.reason === 'other_role'
            ? CROSS_ROLE_DUPLICATE_ERROR_AR
            : 'رقم الهاتف أو البريد الإلكتروني مسجّل مسبقاً بحساب آخر.',
        );
        return;
      }
      let resolvedPhotoUrl: string | undefined;
      if (avatarFile) {
        try {
          resolvedPhotoUrl = await uploadUserAvatar(firebaseUser.uid, avatarFile);
        } catch (photoErr) {
          console.warn('Optional avatar upload skipped during Google completion:', photoErr);
        }
      } else if (avatarSkippedGoogle) {
        resolvedPhotoUrl = '';
      } else if (firebaseUser.photoURL && firebaseUser.photoURL.startsWith('https://') && firebaseUser.photoURL.length <= 600) {
        resolvedPhotoUrl = firebaseUser.photoURL;
      }
      const profile = await completeUserRegistration({
        displayName: cleanName,
        phone: validPhone,
        email: firebaseUser.email || undefined,
        photoUrl: resolvedPhotoUrl,
        primaryRole: existingProfile?.primaryRole || 'client',
        governorate: gov,
        city,
        district,
      });
      onProfileCompleted(profile);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (
        msg.includes(CROSS_ROLE_DUPLICATE_ERROR_AR) ||
        msg.includes('رقم الهاتف مسجّل مسبقاً') ||
        msg.includes(EGYPT_PHONE_ERROR)
      ) {
        setError(msg);
      } else {
        setError(formatFirestoreErrorAr(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendForgotSms = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const validPhone = normalizeEgyptianMobile(forgotPhone);
    if (!validPhone) {
      setError(EGYPT_PHONE_ERROR);
      return;
    }
    setBusy(true);
    try {
      if (!recaptchaRef.current) {
        recaptchaRef.current = new RecaptchaVerifier(auth, 'client-recovery-recaptcha', {
          size: 'invisible',
        });
      }
      const smsPhone = formatE164Phone(validPhone);
      const res = await signInWithPhoneNumber(auth, smsPhone, recaptchaRef.current);
      setForgotConfirm(res);
      setNotice('تم إرسال رمز التحقق (SMS) إلى رقم هاتفك للدخول واستعادة حسابك.');
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
      if (recaptchaRef.current) {
        recaptchaRef.current.clear();
        recaptchaRef.current = null;
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyForgotSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotConfirm) return;
    setBusy(true);
    setError('');
    try {
      await forgotConfirm.confirm(forgotOtp.trim());
      setShowForgot(false);
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSendEmailReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!forgotEmail.trim().includes('@')) {
      setError('أدخل بريداً إلكترونياً صحيحاً.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, forgotEmail.trim());
      setNotice('تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.');
    } catch (err) {
      setError(formatFirestoreErrorAr(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="relative min-h-[100dvh] w-full overflow-x-hidden bg-gradient-to-b from-[#EFF7FF] via-[#FFFFFF] to-[#F4F9FF] flex flex-col justify-between"
    >
      {/* Top Curved Background Swooshes */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 340"
        preserveAspectRatio="none"
        className="pointer-events-none absolute top-0 inset-x-0 w-full h-[30vh] max-h-[290px] z-0"
      >
        <defs>
          <linearGradient id="clientAuthTopLeft" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0066E8" />
            <stop offset="100%" stopColor="#46A8FF" stopOpacity="0.2" />
          </linearGradient>
        </defs>
        <path
          d="M0,0 L1440,0 L1440,145 C1200,250 960,115 700,180 C410,250 180,120 0,210 Z"
          fill="#D7ECFF"
          opacity="0.7"
        />
        <path d="M0,0 L310,0 C205,72 105,140 0,220 Z" fill="url(#clientAuthTopLeft)" />
        <path d="M1440,0 L1210,0 C1295,62 1380,108 1440,152 Z" fill="#CBE5FF" opacity="0.65" />
      </svg>

      {/* Back Button (Top-Left in RTL matching attached reference) */}
      <div className="relative z-20 max-w-2xl w-full mx-auto px-4 pt-4 flex items-center justify-end">
        <button
          type="button"
          onClick={needsMandatoryPhone ? () => void signOutUnified() : onBack}
          aria-label={needsMandatoryPhone ? 'إلغاء وتسجيل الخروج' : 'رجوع إلى اختيار نوع المستخدم'}
          className="w-11 h-11 rounded-full bg-white text-[#0A55C5] shadow-[0_4px_14px_rgba(0,66,160,0.2)] flex items-center justify-center hover:bg-[#F2F7FF] active:scale-95 transition cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
      </div>

      {/* Main Content */}
      <main className="relative z-10 flex-1 w-full max-w-[460px] mx-auto px-4 sm:px-5 pt-1 pb-4 flex flex-col items-center">
        {/* Brand Logo Lockup */}
        <div className="flex flex-col items-center text-center mb-3">
          <svg
            width="136"
            height="56"
            viewBox="0 0 180 76"
            fill="none"
            aria-hidden="true"
            className="w-[116px] sm:w-[136px] h-auto mb-0.5"
          >
            <path
              d="M18 52L90 8L162 52"
              stroke="#004DB3"
              strokeWidth="10"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M126 16H140V38" stroke="#004DB3" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="75" y="29" width="12.5" height="12.5" rx="1.8" fill="#FBBF24" />
            <rect x="92.5" y="29" width="12.5" height="12.5" rx="1.8" fill="#FBBF24" />
            <rect x="75" y="45.5" width="12.5" height="12.5" rx="1.8" fill="#FBBF24" />
            <rect x="92.5" y="45.5" width="12.5" height="12.5" rx="1.8" fill="#FBBF24" />
            <path d="M26 65C64 53 116 53 154 65" stroke="#FBBF24" strokeWidth="6" strokeLinecap="round" />
          </svg>
          <span dir="ltr" className="font-display font-extrabold text-[2rem] sm:text-[2.35rem] leading-none text-[#073486]">
            B.souHoolA
          </span>
          <span className="font-display font-extrabold text-[1.3rem] sm:text-[1.5rem] text-[#0B8F20] mt-0.5 leading-tight">
            الصعب بقى بسهولة
          </span>
          <svg width="190" height="12" viewBox="0 0 240 18" fill="none" aria-hidden="true" className="mt-0.5">
            <path d="M12 12C68 3 172 3 228 12" stroke="#FBBF24" strokeWidth="7" strokeLinecap="round" />
          </svg>
        </div>

        {/* Client Identity Banner Pill (matching attached image: family photo left + blue عميل right) */}
        <div className="w-full max-w-[340px] h-[78px] rounded-full bg-gradient-to-l from-[#0050C8] via-[#0B71EB] to-[#2693FF] shadow-[0_10px_24px_-8px_rgba(0,80,200,0.45)] flex items-center justify-between overflow-hidden mb-5 border-2 border-white">
          <div className="pr-5 pl-2 flex flex-col justify-center text-right text-white">
            <span className="font-display font-extrabold text-[1.65rem] leading-none">عميل</span>
            <span className="font-body font-bold text-[0.8rem] text-white/95 mt-1 whitespace-nowrap">
              أطلب الخدمة بكل سهولة
            </span>
          </div>
          <div className="h-full w-[128px] shrink-0 overflow-hidden rounded-r-[42px] bg-[#D7ECFF] border-r-2 border-white/80">
            {!familyErr ? (
              <img
                src="/assets/welcome/client_photo.png"
                alt="عميل منصة بسهولة"
                referrerPolicy="no-referrer"
                onError={() => setFamilyErr(true)}
                className="w-full h-full object-cover object-top scale-[1.06]"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <UserIcon className="w-8 h-8 text-[#0050C8]" />
              </div>
            )}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            data-testid="auth-error-banner"
            className="w-full mb-3.5 p-3 rounded-2xl bg-[#FFF1F2] border border-[#F4B4BB] text-[#9F1239] text-xs font-medium leading-relaxed flex items-start justify-between gap-2"
          >
            <span>{error}</span>
            <button type="button" onClick={() => setError('')} className="cursor-pointer shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {notice && (
          <div className="w-full mb-3.5 p-3 rounded-2xl bg-[#ECFDF3] border border-[#A6E3B9] text-[#11642B] text-xs font-medium leading-relaxed">
            {notice}
          </div>
        )}

        {/* MANDATORY PHONE COMPLETION STEP AFTER GOOGLE SIGN-IN (Cannot be skipped) */}
        {needsMandatoryPhone && firebaseUser ? (
          <form onSubmit={handleCompleteGooglePhone} className="w-full bg-white/95 backdrop-blur-sm border-2 border-[#7CC0FF] rounded-3xl p-5 shadow-[0_12px_30px_-14px_rgba(0,80,200,0.3)] space-y-3.5">
            <div className="text-center">
              <h2 className="font-display font-extrabold text-lg text-[#073486]">
                استكمال رقم الهاتف الإلزامي
              </h2>
              <p className="text-xs text-[#334E7B] mt-1">
                تم التحقق من حساب Google ({firebaseUser.email}). يرجى إدخال رقم هاتفك للمتابعة وربطه بحسابك — لا يمكن تخطي هذه الخطوة.
              </p>
            </div>

            {renderOptionalAvatarPicker()}

            <div className="relative flex items-center rounded-full border-2 border-[#6BB4FF] bg-white px-4 min-h-[50px]">
              <UserIcon className="w-5 h-5 text-[#0060DF] shrink-0 ml-2.5" />
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="الاسم بالكامل"
                className="flex-1 bg-transparent text-[#08245B] font-bold text-sm placeholder:text-[#7E92AE] focus:outline-none"
              />
            </div>

            <div className="relative flex items-center rounded-full border-2 border-[#6BB4FF] bg-white px-4 min-h-[52px] gap-2">
              <Phone className="w-5 h-5 text-[#0060DF] shrink-0" />
              <input
                type="tel"
                dir="ltr"
                required
                inputMode="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="01012345678"
                aria-label="رقم الهاتف"
                className="flex-1 bg-transparent text-[#08245B] font-mono-tabular font-bold text-sm text-right placeholder:text-[#7E92AE] placeholder:font-body focus:outline-none min-w-0"
              />
            </div>

            <p className="text-[11px] text-[#4A648C] text-center leading-relaxed">
              لا يلزم إدخال المحافظة أو العنوان يدوياً — يتم تحديد موقعك تلقائياً عبر GPS الهاتف عند طلب الخدمة.
            </p>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[52px] rounded-full bg-gradient-to-b from-[#0A7AF0] to-[#004CC2] text-white font-display font-extrabold text-base shadow-[0_10px_22px_-8px_rgba(0,80,200,0.55)] hover:brightness-105 active:scale-[0.98] transition cursor-pointer disabled:opacity-60"
            >
              {busy ? 'جاري حفظ وربط الرقم...' : 'تأكيد الرقم والدخول للتطبيق'}
            </button>

            <button
              type="button"
              onClick={() => void signOutUnified()}
              className="w-full text-xs font-bold text-[#4A648C] hover:text-[#073486] py-1 cursor-pointer"
            >
              استخدام حساب آخر
            </button>
          </form>
        ) : (
          <div className="w-full space-y-3.5">
            {/* Dual Segmented Pill Switch: تسجيل الدخول | حساب جديد */}
            <div className="w-full grid grid-cols-2 rounded-full border-2 border-[#6BB4FF] bg-white p-0.5 shadow-sm overflow-hidden">
              <button
                type="button"
                data-testid="tab-client-login"
                onClick={() => { setMode('login'); setError(''); setNotice(''); }}
                className={`min-h-[48px] rounded-full flex items-center justify-center gap-2 font-display font-extrabold text-base transition-all cursor-pointer whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-gradient-to-b from-[#0A7AF0] to-[#004EC4] text-white shadow-sm'
                    : 'bg-transparent text-[#073486] hover:bg-[#F2F7FF]'
                }`}
              >
                <LogIn className="w-4 h-4 shrink-0" />
                تسجيل الدخول
              </button>
              <button
                type="button"
                data-testid="tab-client-register"
                onClick={() => { setMode('register'); setError(''); setNotice(''); }}
                className={`min-h-[48px] rounded-full flex items-center justify-center gap-2 font-display font-extrabold text-base transition-all cursor-pointer whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-gradient-to-b from-[#0A7AF0] to-[#004EC4] text-white shadow-sm'
                    : 'bg-transparent text-[#073486] hover:bg-[#F2F7FF]'
                }`}
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                حساب جديد
              </button>
            </div>

            {mode === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="space-y-3.5">
                {/* Phone Input */}
                <div className="relative flex items-center rounded-full border-2 border-[#6BB4FF] bg-white/95 px-4 min-h-[54px] gap-2 shadow-sm focus-within:border-[#0059D6] focus-within:ring-2 focus-within:ring-[#0059D6]/20">
                  <Phone className="w-5 h-5 text-[#0060DF] shrink-0" />
                  <input
                    type="text"
                    dir="ltr"
                    required
                    inputMode="text"
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="رقم الهاتف أو البريد الإلكتروني"
                    aria-label="رقم الهاتف أو البريد الإلكتروني"
                    className="flex-1 bg-transparent text-[#08245B] font-mono-tabular font-bold text-base text-right placeholder:text-[#7E92AE] placeholder:font-body focus:outline-none min-w-0"
                  />
                </div>

                {/* Password Input */}
                <div className="relative flex items-center rounded-full border-2 border-[#6BB4FF] bg-white/95 px-4 min-h-[54px] gap-2 shadow-sm focus-within:border-[#0059D6] focus-within:ring-2 focus-within:ring-[#0059D6]/20">
                  <Lock className="w-5 h-5 text-[#0060DF] shrink-0" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="الرقم السري"
                    className="flex-1 bg-transparent text-[#08245B] font-bold text-base placeholder:text-[#7E92AE] focus:outline-none min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="text-[#5C7AA3] hover:text-[#073486] p-1 cursor-pointer shrink-0"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {/* Primary Login Submit */}
                <button
                  type="submit"
                  disabled={busy}
                  data-testid="submit-client-login"
                  className="w-full min-h-[54px] rounded-full bg-gradient-to-b from-[#0A7AF0] to-[#004CC2] text-white font-display font-extrabold text-lg shadow-[0_10px_22px_-8px_rgba(0,80,200,0.55)] hover:brightness-105 active:scale-[0.98] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <LogIn className="w-5 h-5" />
                  {busy ? 'جاري تسجيل الدخول...' : 'تسجيل الدخول'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-3">
                {/* Optional Profile Photo */}
                {renderOptionalAvatarPicker()}

                {/* Full Name */}
                <div className="relative flex items-center rounded-full border-2 border-[#6BB4FF] bg-white/95 px-4 min-h-[50px] gap-2 shadow-sm">
                  <UserIcon className="w-5 h-5 text-[#0060DF] shrink-0" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="الاسم بالكامل"
                    className="flex-1 bg-transparent text-[#08245B] font-bold text-sm placeholder:text-[#7E92AE] focus:outline-none min-w-0"
                  />
                </div>

                {/* Phone */}
                <div className="relative flex items-center rounded-full border-2 border-[#6BB4FF] bg-white/95 px-4 min-h-[50px] gap-2 shadow-sm">
                  <Phone className="w-5 h-5 text-[#0060DF] shrink-0" />
                  <input
                    type="tel"
                    dir="ltr"
                    required
                    inputMode="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="01012345678"
                    aria-label="رقم الهاتف"
                    className="flex-1 bg-transparent text-[#08245B] font-mono-tabular font-bold text-sm text-right placeholder:text-[#7E92AE] placeholder:font-body focus:outline-none min-w-0"
                  />
                </div>

                {/* Password */}
                <div className="relative flex items-center rounded-full border-2 border-[#6BB4FF] bg-white/95 px-4 min-h-[50px] gap-2 shadow-sm">
                  <Lock className="w-5 h-5 text-[#0060DF] shrink-0" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="كلمة المرور"
                    className="flex-1 bg-transparent text-[#08245B] font-bold text-sm placeholder:text-[#7E92AE] focus:outline-none min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label="إظهار أو إخفاء كلمة المرور"
                    className="text-[#5C7AA3] p-1 cursor-pointer shrink-0"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {/* Confirm Password */}
                <div className="relative flex items-center rounded-full border-2 border-[#6BB4FF] bg-white/95 px-4 min-h-[50px] gap-2 shadow-sm">
                  <Lock className="w-5 h-5 text-[#0060DF] shrink-0" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="تأكيد كلمة المرور"
                    className="flex-1 bg-transparent text-[#08245B] font-bold text-sm placeholder:text-[#7E92AE] focus:outline-none min-w-0"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  data-testid="submit-client-register"
                  className="w-full min-h-[52px] rounded-full bg-gradient-to-b from-[#0A7AF0] to-[#004CC2] text-white font-display font-extrabold text-base shadow-[0_10px_22px_-8px_rgba(0,80,200,0.55)] hover:brightness-105 active:scale-[0.98] transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <UserPlus className="w-5 h-5" />
                  {busy ? 'جاري إنشاء الحساب...' : 'إنشاء حساب جديد'}
                </button>
              </form>
            )}

            {/* Divider: أو */}
            <div className="flex items-center gap-3 px-4 py-0.5">
              <div className="h-px flex-1 bg-[#B6D5FA]" />
              <span className="font-display font-bold text-sm text-[#073486]">أو</span>
              <div className="h-px flex-1 bg-[#B6D5FA]" />
            </div>

            {/* Official Google Sign-In Button */}
            <button
              type="button"
              disabled={busy}
              data-testid="client-google-signin"
              onClick={handleGoogleSignIn}
              className="w-full min-h-[52px] px-5 rounded-full bg-white border-2 border-[#0A7AF0] text-[#073486] font-display font-extrabold text-base shadow-sm hover:bg-[#F3F8FF] active:scale-[0.98] transition flex items-center justify-between cursor-pointer disabled:opacity-60"
            >
              <GoogleGIcon />
              <span>التسجيل باستخدام جوجل</span>
              <ChevronLeft className="w-5 h-5 text-[#073486] shrink-0" />
            </button>

            {/* Footer Links: نسيت كلمة المرور؟ | مساعدة */}
            <div className="pt-1 flex items-center justify-between px-3 text-sm font-bold text-[#073486]">
              <button
                type="button"
                onClick={() => { setShowForgot(true); setError(''); setNotice(''); }}
                className="inline-flex items-center gap-1.5 hover:text-[#004CC2] cursor-pointer"
              >
                <RefreshCw className="w-4 h-4 text-[#0060DF]" />
                نسيت كلمة المرور؟
              </button>
              <button
                type="button"
                onClick={() => setShowHelp(true)}
                className="inline-flex items-center gap-1.5 hover:text-[#004CC2] cursor-pointer"
              >
                <HelpCircle className="w-4 h-4 text-[#0060DF]" />
                مساعدة
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Technician + City Skyline + Villa Banner */}
      <footer className="relative z-0 w-full mt-auto overflow-hidden">
        {!bannerErr && (
          <div className="w-full max-w-4xl mx-auto -mb-2 sm:-mb-3">
            <img
              src="/assets/client_auth/city_house_banner.png"
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={() => setBannerErr(true)}
              className="w-full h-[135px] sm:h-[185px] object-cover object-top select-none pointer-events-none"
            />
          </div>
        )}
        <div className="w-full h-[26px] sm:h-[34px]">
          <svg aria-hidden="true" viewBox="0 0 1440 80" preserveAspectRatio="none" className="w-full h-full block">
            <path d="M0,16 C420,66 1020,66 1440,14 L1440,80 L0,80 Z" fill="#FBBF24" />
            <path d="M0,30 C430,78 1010,78 1440,28 L1440,80 L0,80 Z" fill="#0060DF" />
          </svg>
        </div>
      </footer>

      {/* Forgot Password Modal */}
      {showForgot && (
        <div className="fixed inset-0 z-50 bg-[#07204D]/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-3xl p-6 shadow-2xl border-2 border-[#B6D5FA] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-extrabold text-lg text-[#073486]">
                استعادة كلمة المرور
              </h3>
              <button type="button" onClick={() => setShowForgot(false)} className="cursor-pointer text-[#5C7AA3]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-[#EAF3FF] rounded-full">
              <button
                type="button"
                onClick={() => setForgotTab('sms')}
                className={`min-h-[38px] rounded-full text-xs font-bold cursor-pointer ${
                  forgotTab === 'sms' ? 'bg-[#0060DF] text-white' : 'text-[#073486]'
                }`}
              >
                عبر SMS بالهاتف
              </button>
              <button
                type="button"
                onClick={() => setForgotTab('email')}
                className={`min-h-[38px] rounded-full text-xs font-bold cursor-pointer ${
                  forgotTab === 'email' ? 'bg-[#0060DF] text-white' : 'text-[#073486]'
                }`}
              >
                عبر البريد الإلكتروني
              </button>
            </div>

            {forgotTab === 'sms' ? (
              !forgotConfirm ? (
                <form onSubmit={handleSendForgotSms} className="space-y-3">
                  <p className="text-xs text-[#334E7B]">
                    أدخل رقم هاتفك المسجّل لإرسال رمز تحقق SMS واستعادة الدخول مباشرة.
                  </p>
                  <input
                    type="tel"
                    dir="ltr"
                    required
                    value={forgotPhone}
                    onChange={(e) => setForgotPhone(e.target.value)}
                    placeholder="01012345678"
                    className="w-full min-h-[46px] px-4 rounded-full border-2 border-[#6BB4FF] text-sm font-mono-tabular text-right"
                  />
                  <div id="client-recovery-recaptcha" />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[46px] rounded-full bg-[#0060DF] text-white text-sm font-bold cursor-pointer"
                  >
                    {busy ? 'جاري الإرسال...' : 'إرسال رمز الاستعادة'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyForgotSms} className="space-y-3">
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={forgotOtp}
                    onChange={(e) => setForgotOtp(e.target.value)}
                    placeholder="أدخل رمز SMS"
                    className="w-full min-h-[46px] px-4 rounded-full border-2 border-[#6BB4FF] text-center font-mono-tabular tracking-widest"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[46px] rounded-full bg-[#0060DF] text-white text-sm font-bold cursor-pointer"
                  >
                    تأكيد الدخول
                  </button>
                </form>
              )
            ) : (
              <form onSubmit={handleSendEmailReset} className="space-y-3">
                <p className="text-xs text-[#334E7B]">
                  أدخل بريدك الإلكتروني المرتبط بالحساب لإرسال رابط إعادة تعيين كلمة المرور.
                </p>
                <input
                  type="email"
                  dir="ltr"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full min-h-[46px] px-4 rounded-full border-2 border-[#6BB4FF] text-sm text-left"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[46px] rounded-full bg-[#0060DF] text-white text-sm font-bold cursor-pointer"
                >
                  إرسال رابط الاستعادة
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Help Modal */}
      {showHelp && (
        <div className="fixed inset-0 z-50 bg-[#07204D]/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-3xl p-6 shadow-2xl border-2 border-[#B6D5FA] space-y-3.5 text-right">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-extrabold text-lg text-[#073486]">مساعدة العملاء</h3>
              <button type="button" onClick={() => setShowHelp(false)} className="cursor-pointer text-[#5C7AA3]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <ul className="space-y-2.5 text-sm text-[#334E7B] leading-relaxed list-disc pr-5">
              <li>اختر <strong>حساب جديد</strong> لإنشاء حساب باستخدام الاسم ورقم الهاتف وكلمة المرور.</li>
              <li>يمكنك التسجيل السريع عبر <strong>Google</strong>، وبعد التحقق يُطلب رقم الهاتف بشكل إلزامي لربطه بحسابك ومنع التكرار.</li>
              <li>لحسابات الهاتف المسجلة مسبقاً استخدم <strong>تسجيل الدخول</strong> بنفس رقم الهاتف وكلمة المرور.</li>
              <li>عند نسيان كلمة المرور اضغط <strong>نسيت كلمة المرور؟</strong> لاستعادة حسابك عبر SMS أو البريد الإلكتروني.</li>
            </ul>
            <button
              type="button"
              onClick={() => setShowHelp(false)}
              className="w-full min-h-[44px] rounded-full bg-[#0060DF] text-white font-bold text-sm cursor-pointer"
            >
              فهمت
            </button>
          </div>
        </div>
      )}

      {/* Hidden Avatar Inputs (triggered only after user confirms permission prompt) */}
      <input
        ref={avatarCameraInputRef}
        type="file"
        accept="image/*"
        capture="user"
        className="hidden"
        onChange={handleAvatarFileSelected}
      />
      <input
        ref={avatarGalleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleAvatarFileSelected}
      />

      {/* On-Demand Permission Prompt Modal */}
      <PermissionPromptModal
        kind={permissionPrompt?.kind ?? null}
        onConfirm={() => {
          const action = permissionPrompt?.action;
          setPermissionPrompt(null);
          action?.();
        }}
        onCancel={() => setPermissionPrompt(null)}
      />
    </div>
  );
};
