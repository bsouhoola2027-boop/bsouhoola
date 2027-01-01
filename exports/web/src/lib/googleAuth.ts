import {
  getRedirectResult,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type UserCredential,
} from 'firebase/auth';
import { auth, FIREBASE_CONFIG, googleProvider } from './firebase';
import type { UserRole } from '../types';

export type AuthDiagnosticCategory =
  | 'firebase-auth'
  | 'oauth'
  | 'redirect'
  | 'network'
  | 'config'
  | 'cancelled'
  | 'unknown';

export type AuthDiagnosticStage =
  | 'config-check'
  | 'popup'
  | 'redirect-start'
  | 'redirect-result'
  | 'native-android'
  | 'firebase-credential'
  | 'sign-out';

export interface AuthDiagnosticEntry {
  timestamp: string;
  stage: AuthDiagnosticStage;
  platform: 'android-capacitor' | 'web';
  category: AuthDiagnosticCategory;
  code: string;
  origin: string;
  summary: string;
}

interface NativeGoogleAuthResult {
  idToken?: string;
  email?: string;
  displayName?: string;
  photoUrl?: string;
}

interface NativeGoogleAuthBridge {
  signIn(options: { serverClientId: string }): Promise<NativeGoogleAuthResult>;
  signOut(): Promise<void>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    NativeGoogleAuth?: NativeGoogleAuthBridge;
  };
}

const REDIRECT_ROLE_KEY = 'bsouhoola_google_redirect_role';
const MAX_DIAGNOSTIC_LOG = 12;
const diagnosticHistory: AuthDiagnosticEntry[] = [];
let signInInFlight = false;

function getCapacitor(): CapacitorGlobal | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { Capacitor?: CapacitorGlobal };
  return w.Capacitor || null;
}

export function isNativeAndroidCapacitor(): boolean {
  const cap = getCapacitor();
  if (!cap) return false;
  try {
    return Boolean(cap.isNativePlatform?.() && cap.getPlatform?.() === 'android');
  } catch {
    return false;
  }
}

function getNativeGoogleBridge(): NativeGoogleAuthBridge | null {
  return getCapacitor()?.Plugins?.NativeGoogleAuth || null;
}

function getSafeOriginHost(): string {
  if (typeof window === 'undefined' || !window.location) return 'unknown';
  return window.location.hostname || window.location.protocol || 'unknown';
}

function isInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function extractRawErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const val = (error as { code?: unknown }).code;
    if (typeof val === 'string' && val.trim()) return val.trim();
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  }
  const msg = error instanceof Error ? error.message : String(error || '');
  const authMatch = msg.match(/auth\/[a-z0-9-]+/i);
  if (authMatch) return authMatch[0].toLowerCase();
  const nativeMatch = msg.match(/NATIVE_GOOGLE_[A-Z0-9_]+/);
  if (nativeMatch) return nativeMatch[0];
  const oauthMatch = msg.match(/\b(redirect_uri_mismatch|invalid_client|access_denied)\b/i);
  if (oauthMatch) return oauthMatch[1].toLowerCase();
  return 'unknown';
}

function categorizeErrorCode(code: string): AuthDiagnosticCategory {
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    code === 'auth/redirect-cancelled-by-user' ||
    code === 'NATIVE_GOOGLE_12501' ||
    code === 'NATIVE_GOOGLE_16'
  ) {
    return 'cancelled';
  }
  if (
    code === 'auth/network-request-failed' ||
    code === 'NATIVE_GOOGLE_7' ||
    code === 'offline' ||
    code === 'unavailable'
  ) {
    return 'network';
  }
  if (
    code === 'auth/redirect-operation-pending' ||
    code === 'auth/web-storage-unsupported' ||
    code === 'auth/popup-blocked' ||
    code === 'auth/operation-not-supported-in-this-environment'
  ) {
    return 'redirect';
  }
  if (
    code === 'auth/unauthorized-domain' ||
    code === 'auth/invalid-api-key' ||
    code === 'auth/app-not-authorized' ||
    code === 'auth/operation-not-allowed' ||
    code === 'auth/missing-or-invalid-nonce' ||
    code === 'NATIVE_GOOGLE_10' ||
    code === 'MISSING_CONFIG' ||
    code === 'NATIVE_BRIDGE_MISSING'
  ) {
    return 'config';
  }
  if (
    code === 'auth/invalid-oauth-client-id' ||
    code === 'auth/invalid-client-id' ||
    code === 'auth/account-exists-with-different-credential' ||
    code === 'auth/invalid-credential' ||
    code === 'redirect_uri_mismatch' ||
    code === 'invalid_client' ||
    code === 'access_denied' ||
    code === 'NATIVE_GOOGLE_12500' ||
    code === 'NATIVE_GOOGLE_12502' ||
    code === 'MISSING_ID_TOKEN'
  ) {
    return 'oauth';
  }
  if (code.startsWith('auth/')) return 'firebase-auth';
  return 'unknown';
}

/**
 * Records a strictly sanitized diagnostic entry (zero API keys, tokens, emails, or personal data).
 */
export function recordAuthDiagnostic(params: {
  stage: AuthDiagnosticStage;
  code: string;
  summary: string;
  category?: AuthDiagnosticCategory;
}): AuthDiagnosticEntry {
  const entry: AuthDiagnosticEntry = {
    timestamp: new Date().toISOString(),
    stage: params.stage,
    platform: isNativeAndroidCapacitor() ? 'android-capacitor' : 'web',
    category: params.category || categorizeErrorCode(params.code),
    code: params.code.slice(0, 80),
    origin: getSafeOriginHost().slice(0, 120),
    summary: params.summary.slice(0, 220),
  };
  diagnosticHistory.push(entry);
  if (diagnosticHistory.length > MAX_DIAGNOSTIC_LOG) {
    diagnosticHistory.shift();
  }
  console.error(
    `[B.souHooLA Auth Diagnostic] stage=${entry.stage} platform=${entry.platform} category=${entry.category} code=${entry.code} origin=${entry.origin} summary=${entry.summary}`,
  );
  return entry;
}

export function getAuthDiagnostics(): readonly AuthDiagnosticEntry[] {
  return diagnosticHistory;
}

export function formatGoogleAuthErrorAr(
  error: unknown,
  stage: AuthDiagnosticStage = 'popup',
): string {
  const code = extractRawErrorCode(error);
  const host = getSafeOriginHost();

  const messageByCode: Record<string, { category: AuthDiagnosticCategory; message: string }> = {
    'auth/unauthorized-domain': {
      category: 'config',
      message: `هذا النطاق (${host}) غير مضاف ضمن النطاقات المصرح بها (Authorized domains) في Firebase Console -> Authentication -> Settings. (الرمز: auth/unauthorized-domain)`,
    },
    'auth/operation-not-allowed': {
      category: 'config',
      message: 'تسجيل الدخول بحساب Google غير مفعّل في Firebase Console -> Authentication -> Sign-in method. (الرمز: auth/operation-not-allowed)',
    },
    'auth/popup-blocked': {
      category: 'redirect',
      message: isInIframe()
        ? 'المتصفح منع نافذة تسجيل الدخول بحساب Google. اسمح بالنوافذ المنبثقة أو افتح الموقع مباشرة في متصفح Chrome/Safari. (الرمز: auth/popup-blocked)'
        : 'المتصفح منع نافذة تسجيل الدخول. يرجى السماح بالنوافذ المنبثقة والمحاولة مجدداً. (الرمز: auth/popup-blocked)',
    },
    'auth/popup-closed-by-user': {
      category: 'cancelled',
      message: 'تم إغلاق نافذة تسجيل الدخول بحساب Google قبل إكمال العملية. (الرمز: auth/popup-closed-by-user)',
    },
    'auth/cancelled-popup-request': {
      category: 'cancelled',
      message: 'تم إلغاء الطلب السابق لأن نافذة تسجيل دخول أخرى فُتحت. اضغط مرة أخرى للمتابعة. (الرمز: auth/cancelled-popup-request)',
    },
    'auth/operation-not-supported-in-this-environment': {
      category: 'redirect',
      message: 'هذه البيئة لا تدعم نوافذ تسجيل الدخول المنبثقة. افتح الموقع في متصفح Chrome/Safari أو حدّث تطبيق Android لآخر إصدار. (الرمز: auth/operation-not-supported-in-this-environment)',
    },
    'auth/redirect-cancelled-by-user': {
      category: 'cancelled',
      message: 'تم إلغاء التحويل لتسجيل الدخول بحساب Google قبل اكتماله. (الرمز: auth/redirect-cancelled-by-user)',
    },
    'auth/redirect-operation-pending': {
      category: 'redirect',
      message: 'توجد عملية تسجيل دخول قيد التنفيذ بالفعل. انتظر لحظة ثم أعد المحاولة. (الرمز: auth/redirect-operation-pending)',
    },
    'auth/web-storage-unsupported': {
      category: 'redirect',
      message: 'المتصفح يمنع التخزين المحلي وملفات تعريف الارتباط اللازمة لحفظ جلسة Google. فعّل Cookies أو افتح الموقع في Chrome. (الرمز: auth/web-storage-unsupported)',
    },
    'auth/account-exists-with-different-credential': {
      category: 'oauth',
      message: 'هذا البريد الإلكتروني مرتبط بالفعل بطريقة تسجيل دخول أخرى. ادخل بنفس الطريقة السابقة ثم أعد المحاولة. (الرمز: auth/account-exists-with-different-credential)',
    },
    'auth/invalid-credential': {
      category: 'oauth',
      message: 'تعذّر التحقق من بيانات اعتماد Google. أعد المحاولة أو اختر حساب Google آخر. (الرمز: auth/invalid-credential)',
    },
    'auth/invalid-oauth-client-id': {
      category: 'oauth',
      message: 'معرّف Google OAuth Client غير صالح أو لا يطابق مشروع Firebase الحالي. (الرمز: auth/invalid-oauth-client-id)',
    },
    'auth/invalid-client-id': {
      category: 'oauth',
      message: 'معرّف OAuth Client غير متطابق مع إعدادات مشروع Firebase. (الرمز: auth/invalid-client-id)',
    },
    redirect_uri_mismatch: {
      category: 'oauth',
      message: `عنوان إعادة التوجيه (redirect_uri) غير مضاف في Google Cloud Console -> Credentials -> Web OAuth Client (${FIREBASE_CONFIG.authDomain}/__/auth/handler). (الرمز: redirect_uri_mismatch)`,
    },
    invalid_client: {
      category: 'oauth',
      message: 'معرّف OAuth Client غير صالح أو محذوف في Google Cloud Console. تحقق من تطابق Web Client ID مع مشروع Firebase. (الرمز: invalid_client)',
    },
    access_denied: {
      category: 'cancelled',
      message: 'تم رفض صلاحية الدخول بحساب Google أو أن التطبيق في وضع الاختبار وهذا البريد غير مضاف في Test users داخل Google Cloud Console. (الرمز: access_denied)',
    },
    'auth/invalid-api-key': {
      category: 'config',
      message: 'مفتاح ربط Firebase غير صالح في إعدادات التطبيق. (الرمز: auth/invalid-api-key)',
    },
    'auth/app-not-authorized': {
      category: 'config',
      message: 'هذا التطبيق غير مصرح له باستخدام مصادقة Firebase. تحقق من بصمات SHA-1/SHA-256 واسم الحزمة com.bsouhoola.app. (الرمز: auth/app-not-authorized)',
    },
    'auth/user-disabled': {
      category: 'firebase-auth',
      message: 'هذا الحساب معطّل من قِبل الإدارة. (الرمز: auth/user-disabled)',
    },
    'auth/network-request-failed': {
      category: 'network',
      message: 'تعذّر الاتصال بخوادم Google أو Firebase. تحقق من اتصال الإنترنت وأعد المحاولة. (الرمز: auth/network-request-failed)',
    },
    'auth/internal-error': {
      category: 'oauth',
      message: 'حدث خطأ داخلي في مصادقة Google/Firebase. تأكد من صحة إعدادات OAuth وAuthorized domains وتفعيل Cookies ثم أعد المحاولة. (الرمز: auth/internal-error)',
    },
    'auth/too-many-requests': {
      category: 'firebase-auth',
      message: 'محاولات كثيرة خلال وقت قصير. انتظر قليلاً ثم أعد المحاولة. (الرمز: auth/too-many-requests)',
    },
    'NATIVE_GOOGLE_10': {
      category: 'config',
      message: 'تعذّر التحقق من توقيع تطبيق Android لدى Google (كود 10). تأكد من تطابق اسم الحزمة com.bsouhoola.app وإضافة بصمتي SHA-1 وSHA-256 لمفتاح الإصدار في Firebase Console وتحديث google-services.json.',
    },
    'NATIVE_GOOGLE_12500': {
      category: 'oauth',
      message: 'فشل تسجيل الدخول بحساب Google على Android (كود 12500). تأكد من إكمال شاشة موافقة OAuth وإضافة البريد الإلكتروني للدعم وحسابات الاختبار في Google Cloud Console.',
    },
    'NATIVE_GOOGLE_12501': {
      category: 'cancelled',
      message: 'تم إلغاء تسجيل الدخول بحساب Google قبل اختيار الحساب. (الرمز: NATIVE_GOOGLE_12501)',
    },
    'NATIVE_GOOGLE_16': {
      category: 'cancelled',
      message: 'تم إلغاء نافذة Google قبل إكمال العملية. (الرمز: NATIVE_GOOGLE_16)',
    },
    'NATIVE_GOOGLE_7': {
      category: 'network',
      message: 'تعذّر الاتصال بخدمات Google Play. تحقق من اتصال الإنترنت وأعد المحاولة. (الرمز: NATIVE_GOOGLE_7)',
    },
    'NATIVE_GOOGLE_12502': {
      category: 'oauth',
      message: 'توجد عملية تسجيل دخول بحساب Google قيد التنفيذ بالفعل. انتظر لحظة ثم أعد المحاولة. (الرمز: NATIVE_GOOGLE_12502)',
    },
    'MISSING_ID_TOKEN': {
      category: 'oauth',
      message: 'لم يُرجع Google رمز التحقق (ID Token). تأكد من مطابقة Web OAuth Client ID مع مشروع Firebase. (الرمز: MISSING_ID_TOKEN)',
    },
    'NATIVE_BRIDGE_MISSING': {
      category: 'config',
      message: 'هذه النسخة المثبّتة من تطبيق Android لا تحتوي على وحدة تسجيل الدخول الأصلية بحساب Google. يرجى التحديث إلى آخر نسخة APK مبنية بعد الإصلاح. (الرمز: NATIVE_BRIDGE_MISSING)',
    },
    'MISSING_CONFIG': {
      category: 'config',
      message: 'إعدادات Firebase/OAuth غير مكتملة في التطبيق. (الرمز: MISSING_CONFIG)',
    },
    offline: {
      category: 'network',
      message: 'لا يوجد اتصال بالإنترنت حالياً. يرجى الاتصال بالشبكة والمحاولة مجدداً. (الرمز: offline)',
    },
  };

  const mapped = messageByCode[code];
  const category = mapped?.category || categorizeErrorCode(code);
  let message =
    mapped?.message ||
    `تعذّر إكمال تسجيل الدخول بحساب Google. أعد المحاولة أو استخدم رقم الهاتف. (الرمز: ${code})`;

  if (code === 'NATIVE_GOOGLE_10') {
    const rawMsg = error instanceof Error ? error.message : String(error || '');
    const sha1Match = rawMsg.match(/SHA1=([0-9A-F:]{59})/i);
    const sha256Match = rawMsg.match(/SHA256=([0-9A-F:]{95})/i);
    const srcMatch = rawMsg.match(/SRC=([a-z0-9_]+)/i);
    const extras: string[] = [];
    if (srcMatch) extras.push(`المصدر: ${srcMatch[1]}`);
    if (sha1Match) extras.push(`SHA-1: ${sha1Match[1].toUpperCase()}`);
    if (sha256Match) extras.push(`SHA-256: ${sha256Match[1].toUpperCase()}`);
    if (extras.length > 0) {
      message = `${message} (${extras.join(' | ')})`;
    }
  }

  recordAuthDiagnostic({
    stage,
    code,
    category,
    summary: message,
  });

  return message;
}

function validateFirebaseWebConfig(): void {
  const missing: string[] = [];
  if (!FIREBASE_CONFIG.projectId) missing.push('projectId');
  if (!FIREBASE_CONFIG.apiKey) missing.push('apiKey');
  if (!FIREBASE_CONFIG.authDomain) missing.push('authDomain');
  if (!FIREBASE_CONFIG.oAuthClientId) missing.push('oAuthClientId');
  if (missing.length > 0) {
    const err = new Error(`MISSING_CONFIG:${missing.join(',')}`) as Error & { code?: string };
    err.code = 'MISSING_CONFIG';
    throw err;
  }
  const clientId = FIREBASE_CONFIG.oAuthClientId.trim();
  const senderId = String(FIREBASE_CONFIG.messagingSenderId || '').trim();
  if (
    !clientId.endsWith('.apps.googleusercontent.com') ||
    (senderId && !clientId.startsWith(`${senderId}-`))
  ) {
    const err = new Error('auth/invalid-oauth-client-id') as Error & { code?: string };
    err.code = 'auth/invalid-oauth-client-id';
    throw err;
  }
}

export interface GoogleSignInOutcome {
  status: 'signed_in' | 'redirecting';
  credential?: UserCredential;
}

/**
 * Unified Google Sign-In handler:
 * - Android Capacitor APK: uses native Google Play Services bridge (`NativeGoogleAuth`)
 *   to obtain an ID Token and exchanges it with Firebase Auth (`signInWithCredential`),
 *   completely avoiding broken WebView popups and `https://localhost` domain errors.
 * - Website / Mobile Browser: uses `signInWithPopup` first (required for iframe preview),
 *   and cleanly falls back to `signInWithRedirect` when popups are blocked in top-level browsers.
 */
export async function signInWithGoogleUnified(
  intendedRole: UserRole = 'client',
): Promise<GoogleSignInOutcome> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const err = new Error('offline') as Error & { code?: string };
    err.code = 'offline';
    throw err;
  }

  if (signInInFlight) {
    const err = new Error('auth/redirect-operation-pending') as Error & { code?: string };
    err.code = 'auth/redirect-operation-pending';
    throw err;
  }

  validateFirebaseWebConfig();
  googleProvider.setCustomParameters({ prompt: 'select_account' });
  signInInFlight = true;

  let redirecting = false;
  try {
    // 1) Android Native APK path
    if (isNativeAndroidCapacitor()) {
      const bridge = getNativeGoogleBridge();
      if (!bridge) {
        const err = new Error('NATIVE_BRIDGE_MISSING') as Error & { code?: string };
        err.code = 'NATIVE_BRIDGE_MISSING';
        throw err;
      }

      let nativeRes: NativeGoogleAuthResult;
      try {
        nativeRes = await bridge.signIn({
          serverClientId: FIREBASE_CONFIG.oAuthClientId,
        });
      } catch (nativeErr) {
        const code = extractRawErrorCode(nativeErr);
        const rawMsg = nativeErr instanceof Error ? nativeErr.message : String(nativeErr || '');
        const wrapped = new Error(rawMsg ? `${code} ${rawMsg}` : code) as Error & { code?: string };
        wrapped.code = code;
        throw wrapped;
      }

      if (!nativeRes?.idToken) {
        const err = new Error('MISSING_ID_TOKEN') as Error & { code?: string };
        err.code = 'MISSING_ID_TOKEN';
        throw err;
      }

      try {
        const fbCred = GoogleAuthProvider.credential(nativeRes.idToken);
        const userCred = await signInWithCredential(auth, fbCred);
        return { status: 'signed_in', credential: userCred };
      } catch (credErr) {
        recordAuthDiagnostic({
          stage: 'firebase-credential',
          code: extractRawErrorCode(credErr),
          summary: 'Failed to exchange Google ID token with Firebase Auth.',
        });
        throw credErr;
      }
    }

    // 2) Website / Browser path
    try {
      const userCred = await signInWithPopup(auth, googleProvider);
      return { status: 'signed_in', credential: userCred };
    } catch (popupErr) {
      const code = extractRawErrorCode(popupErr);
      const canFallbackToRedirect =
        !isInIframe() &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment');

      if (canFallbackToRedirect) {
        recordAuthDiagnostic({
          stage: 'redirect-start',
          code,
          category: 'redirect',
          summary: 'Popup unavailable in browser; switching cleanly to signInWithRedirect.',
        });
        try {
          window.sessionStorage.setItem(REDIRECT_ROLE_KEY, intendedRole);
        } catch {
          // Ignore sessionStorage restrictions
        }
        redirecting = true;
        await signInWithRedirect(auth, googleProvider);
        return { status: 'redirecting' };
      }

      throw popupErr;
    }
  } finally {
    if (!redirecting) {
      signInInFlight = false;
    }
  }
}

export interface GoogleRedirectOutcome {
  userCredential: UserCredential | null;
  intendedRole: UserRole | null;
  errorMessage: string | null;
}

/**
 * Checks once on app startup for a completed `signInWithRedirect` flow.
 * Never throws, and always clears the saved role hint.
 */
export async function consumeGoogleRedirectResult(): Promise<GoogleRedirectOutcome> {
  if (isNativeAndroidCapacitor()) {
    return { userCredential: null, intendedRole: null, errorMessage: null };
  }

  let savedRole: UserRole | null = null;
  try {
    const raw = window.sessionStorage.getItem(REDIRECT_ROLE_KEY);
    if (raw === 'client' || raw === 'provider' || raw === 'parts_shop' || raw === 'admin') {
      savedRole = raw;
    }
  } catch {
    // Ignore storage access errors
  }

  try {
    const result = await getRedirectResult(auth);
    if (result) {
      try {
        window.sessionStorage.removeItem(REDIRECT_ROLE_KEY);
      } catch {
        // Ignore
      }
      return {
        userCredential: result,
        intendedRole: savedRole,
        errorMessage: null,
      };
    }
    return { userCredential: null, intendedRole: null, errorMessage: null };
  } catch (err) {
    try {
      window.sessionStorage.removeItem(REDIRECT_ROLE_KEY);
    } catch {
      // Ignore
    }
    return {
      userCredential: null,
      intendedRole: savedRole,
      errorMessage: formatGoogleAuthErrorAr(err, 'redirect-result'),
    };
  }
}

/**
 * Signs out of Firebase Auth and also clears the cached Google account on Android
 * so the account picker always appears on the next sign-in attempt.
 */
export async function signOutUnified(): Promise<void> {
  if (isNativeAndroidCapacitor()) {
    const bridge = getNativeGoogleBridge();
    if (bridge) {
      try {
        await bridge.signOut();
      } catch {
        // Proceed cleanly to Firebase signOut
      }
    }
  }
  await signOut(auth);
}
