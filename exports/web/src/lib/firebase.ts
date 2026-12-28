import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, getAuth, GoogleAuthProvider, setPersistence } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

export const ADMIN_EMAIL = 'bsouhoola2027@gmail.com';
export const FIREBASE_CONFIG = firebaseConfig;

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
void setPersistence(auth, browserLocalPersistence).catch(() => {});
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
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

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('يرجى التحقق من إعدادات الاتصال بقاعدة بيانات Firebase.');
      return false;
    }
    // Permission denied or missing doc still confirms server reachability
    return true;
  }
}

export function formatFirestoreErrorAr(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('Quota exceeded')) {
    return 'تم تجاوز الحصة اليومية المجانية لقاعدة البيانات. يتم التحديث تلقائياً في اليوم التالي.';
  }
  if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
    return 'لا توجد صلاحية لتنفيذ هذا الإجراء حالياً. تأكد من تسجيل الدخول بحساب مفعّل.';
  }
  if (raw.includes('offline') || raw.includes('network-request-failed')) {
    return 'تعذّر الاتصال بالخادم. يرجى التحقق من اتصال الإنترنت والمحاولة مجدداً.';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'خاصية الدخول برقم الهاتف (SMS) غير مفعّلة بعد في لوحة Firebase. يمكنك استخدام الدخول بحساب Google مؤقتاً أو تفعيل Phone من Firebase Console -> Authentication -> Sign-in method.';
  }
  if (raw.includes('auth/invalid-phone-number')) {
    return 'من فضلك أدخل رقم موبايل مصري صحيح مكوّن من 11 رقمًا';
  }
  if (raw.includes('auth/invalid-verification-code')) {
    return 'رمز التحقق غير صحيح. يرجى التأكد من الرقم وإعادة المحاولة.';
  }
  if (raw.includes('auth/too-many-requests')) {
    return 'تم إرسال طلبات كثيرة خلال وقت قصير. انتظر قليلاً ثم حاول مجدداً.';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'تم إغلاق نافذة تسجيل الدخول قبل إكمال العملية.';
  }
  if (raw.includes('auth/captcha-check-failed')) {
    return 'تعذّر التحقق الأمني (reCAPTCHA). أضف نطاق الموقع إلى Authorized domains في Firebase Console.';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'رقم الهاتف مسجّل مسبقاً. يرجى تسجيل الدخول أو استخدام استعادة كلمة المرور.';
  }
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
    return 'رقم الهاتف أو كلمة المرور غير صحيحة. تأكد من البيانات أو أنشئ حساباً جديداً.';
  }
  if (raw.includes('auth/weak-password')) {
    return 'كلمة المرور ضعيفة. يرجى استخدام 6 أحرف أو أرقام على الأقل.';
  }
  return 'حدث خطأ أثناء تنفيذ الطلب. يرجى المحاولة مرة أخرى.';
}

void testConnection();
