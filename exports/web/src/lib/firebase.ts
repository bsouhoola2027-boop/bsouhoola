import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import { browserLocalPersistence, getAuth, GoogleAuthProvider, setPersistence } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, initializeFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  normalizeEgyptianMobile,
  toInternalPhoneKey,
  toLocalEgyptianDisplay,
} from './phone';

export const ADMIN_EMAIL = 'bsouhoola2027@gmail.com';
export const ADMIN_PHONE = '01060955911';
export const FIREBASE_CONFIG = firebaseConfig;

export interface ResolvedLoginTarget {
  authEmail: string;
  isAdminIdentifier: boolean;
  phone: string | null;
}

export function isAdminLoginIdentifier(raw: string): boolean {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return false;
  if (trimmed === ADMIN_EMAIL) return true;
  if (trimmed.includes('@')) return false;
  const localPhone = toLocalEgyptianDisplay(trimmed);
  return localPhone === ADMIN_PHONE;
}

/**
 * Maps a login input (admin email, admin phone, or Egyptian mobile number) to a single
 * Firebase Authentication email identifier without creating duplicate accounts.
 */
export function resolveLoginAuthTarget(raw: string): ResolvedLoginTarget | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (isAdminLoginIdentifier(trimmed)) {
    return {
      authEmail: ADMIN_EMAIL,
      isAdminIdentifier: true,
      phone: ADMIN_PHONE,
    };
  }
  const validPhone = normalizeEgyptianMobile(trimmed);
  if (!validPhone) return null;
  return {
    authEmail: `p_${toInternalPhoneKey(validPhone)}@bsouhoola.app`,
    isAdminIdentifier: false,
    phone: validPhone,
  };
}

export const app = initializeApp(firebaseConfig);

// Optional Firebase App Check (enabled only when VITE_FIREBASE_APP_CHECK_SITE_KEY is provided)
export const appCheck = (() => {
  if (typeof window === 'undefined') return null;
  const siteKey = import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY;
  if (!siteKey || typeof siteKey !== 'string' || !siteKey.trim()) return null;
  try {
    return initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(siteKey.trim()),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (err) {
    console.warn('[B.souHooLA AppCheck] optional initialization skipped:', err);
    return null;
  }
})();

export const db = (() => {
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
})();
export const auth = getAuth(app);
void setPersistence(auth, browserLocalPersistence).catch((err) => {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || 'unknown')
      : 'unknown';
  console.warn(`[B.souHooLA Auth Diagnostic] stage=persistence code=${code}`);
});
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('email');
googleProvider.addScope('profile');
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function isTransientConnectivityError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code === 'unavailable' ||
    msg.includes('the client is offline') ||
    msg.includes('unavailable') ||
    msg.includes('network-request-failed')
  );
}

export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }

  const delays = [0, 1500, 3000];
  for (let attempt = 0; attempt < delays.length; attempt += 1) {
    if (delays[attempt] > 0) {
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
      return true;
    } catch (error) {
      if (!isTransientConnectivityError(error)) {
        // Permission denied or missing doc confirms the Firestore backend is reachable
        return true;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return false;
      }
      if (attempt === delays.length - 1) {
        console.warn('تعذّر الوصول المؤقت إلى قاعدة بيانات Firebase. سيعاود التطبيق الاتصال تلقائياً عند توفر الشبكة.');
        return false;
      }
    }
  }
  return false;
}

export function formatFirestoreErrorAr(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('Quota exceeded')) {
    return 'تم تجاوز الحصة اليومية المجانية لقاعدة البيانات. يتم التحديث تلقائياً في اليوم التالي.';
  }
  if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
    return 'لا توجد صلاحية لتنفيذ هذا الإجراء حالياً. تأكد من تسجيل الدخول بحساب مفعّل.';
  }
  if (raw.includes('offline') || raw.includes('unavailable') || raw.includes('network-request-failed')) {
    return 'تعذّر الاتصال بالخادم. يرجى التحقق من اتصال الإنترنت والمحاولة مجدداً.';
  }
  if (raw.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return `النطاق الحالي (${host}) غير مضاف ضمن Authorized domains في Firebase Console -> Authentication -> Settings. (auth/unauthorized-domain)`;
  }
  if (raw.includes('auth/popup-blocked')) {
    return 'المتصفح منع نافذة تسجيل الدخول المنبثقة. اسمح بالنوافذ المنبثقة أو افتح الموقع في Chrome/Safari. (auth/popup-blocked)';
  }
  if (raw.includes('auth/cancelled-popup-request')) {
    return 'تم إلغاء الطلب السابق لأن نافذة أخرى فُتحت. حاول مجدداً. (auth/cancelled-popup-request)';
  }
  if (raw.includes('auth/operation-not-supported-in-this-environment')) {
    return 'هذه البيئة لا تدعم نافذة تسجيل الدخول المنبثقة. افتح الموقع في Chrome/Safari أو حدّث تطبيق Android. (auth/operation-not-supported-in-this-environment)';
  }
  if (raw.includes('auth/account-exists-with-different-credential')) {
    return 'هذا البريد الإلكتروني مرتبط بالفعل بطريقة تسجيل دخول أخرى. ادخل بنفس الطريقة السابقة. (auth/account-exists-with-different-credential)';
  }
  if (raw.includes('auth/web-storage-unsupported')) {
    return 'المتصفح يمنع التخزين المحلي وCookies اللازمة لتسجيل الدخول. فعّلها أو افتح الموقع في Chrome. (auth/web-storage-unsupported)';
  }
  if (raw.includes('auth/internal-error')) {
    return 'حدث خطأ داخلي في مصادقة Firebase/Google. تحقق من إعدادات OAuth والنطاقات المصرح بها. (auth/internal-error)';
  }
  if (raw.includes('auth/invalid-oauth-client-id') || raw.includes('auth/invalid-client-id')) {
    return 'معرّف Google OAuth Client غير متطابق مع مشروع Firebase. (auth/invalid-oauth-client-id)';
  }
  if (raw.includes('auth/user-disabled')) {
    return 'تم تعطيل هذا الحساب من قِبل الإدارة. (auth/user-disabled)';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'طريقة تسجيل الدخول المطلوبة غير مفعّلة بعد في Firebase Console -> Authentication -> Sign-in method. (auth/operation-not-allowed)';
  }
  if (raw.includes('auth/invalid-phone-number')) {
    return 'من فضلك أدخل رقم موبايل مصري صحيح مكوّن من 11 رقمًا';
  }
  if (raw.includes('auth/invalid-verification-code')) {
    return 'رمز التحقق غير صحيح. يرجى التأكد من الرقم وإعادة المحاولة.';
  }
  if (raw.includes('auth/too-many-requests')) {
    return 'تم إرسال طلبات كثيرة خلال وقت قصير. انتظر قليلاً ثم حاول مجدداً. (auth/too-many-requests)';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'تم إغلاق نافذة تسجيل الدخول قبل إكمال العملية. (auth/popup-closed-by-user)';
  }
  if (raw.includes('auth/captcha-check-failed')) {
    return 'تعذّر التحقق الأمني (reCAPTCHA). أضف نطاق الموقع إلى Authorized domains في Firebase Console. (auth/captcha-check-failed)';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'رقم الهاتف مسجّل مسبقاً. يرجى تسجيل الدخول أو استخدام استعادة كلمة المرور.';
  }
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
    return 'بيانات الدخول (رقم الهاتف أو البريد الإلكتروني) أو كلمة المرور غير صحيحة.';
  }
  if (raw.includes('auth/weak-password')) {
    return 'كلمة المرور ضعيفة. يرجى استخدام 6 أحرف أو أرقام على الأقل.';
  }
  const authCodeMatch = raw.match(/auth\/[a-z0-9-]+/i);
  if (authCodeMatch) {
    return `حدث خطأ في المصادقة. يرجى المحاولة مرة أخرى. (${authCodeMatch[0].toLowerCase()})`;
  }
  return 'حدث خطأ أثناء تنفيذ الطلب. يرجى المحاولة مرة أخرى.';
}

void testConnection();
