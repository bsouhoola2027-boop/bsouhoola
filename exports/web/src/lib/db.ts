import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  ADMIN_EMAIL,
  ADMIN_PHONE,
  auth,
  db,
  handleFirestoreError,
  OperationType,
  storage,
} from './firebase';
import {
  EGYPT_PHONE_ERROR,
  normalizeEgyptianMobile,
  toInternalPhoneKey,
  toInternalSmsFormat,
} from './phone';
import {
  calculateDistanceKm,
  isInsideEgypt,
  isValidCoords,
  ORDER_DISPATCH_RADIUS_KM,
  OUTSIDE_EGYPT_ERROR_AR,
} from './geo';
import {
  CROSS_ROLE_DUPLICATE_ERROR_AR,
  type AccountStatus,
  type Advertisement,
  type FeeStatus,
  type OrderPrivateContact,
  type OrderResponse,
  type PartsShop,
  type PlatformSettings,
  ProviderFee,
  ProviderProfile,
  ProviderStatus,
  Review,
  ServiceCategory,
  ServiceOrder,
  SupportTicket,
  TicketStatus,
  TicketType,
  UserCodeIndex,
  UserProfile,
  UserRole,
} from '../types';

export const DEFAULT_SERVICES_SEED: Omit<ServiceCategory, 'createdAt' | 'updatedAt'>[] = [
  { id: 'doctor', nameAr: 'دكتور', descriptionAr: 'استشارات وزيارات طبية منزلية وفحوصات عامة.', iconKey: 'stethoscope', imageUrl: '/assets/services/doctor.jpg', isActive: true, sortOrder: 1 },
  { id: 'nurse', nameAr: 'ممرض وممرضة', descriptionAr: 'رعاية تمريضية منزلية، حقن، غيار جروح، ومتابعة المرضى.', iconKey: 'heart', imageUrl: '/assets/services/nurse.jpg', isActive: true, sortOrder: 2 },
  { id: 'engineer', nameAr: 'مهندس', descriptionAr: 'استشارات هندسية، إشراف على التشطيبات والمباني.', iconKey: 'compass', imageUrl: '/assets/services/engineer.jpg', isActive: true, sortOrder: 3 },
  { id: 'lawyer', nameAr: 'محامي', descriptionAr: 'استشارات قانونية وصياغة عقود وتمثيل قانوني.', iconKey: 'scale', imageUrl: '/assets/services/lawyer.jpg', isActive: true, sortOrder: 4 },
  { id: 'accountant', nameAr: 'محاسب', descriptionAr: 'محاسبة مالية، ضرائب، ومراجعة حسابات الشركات والأفراد.', iconKey: 'calculator', imageUrl: '/assets/services/accountant.jpg', isActive: true, sortOrder: 5 },
  { id: 'tutor', nameAr: 'مدرس', descriptionAr: 'دروس خصوصية ومراجعات لمختلف المراحل الدراسية.', iconKey: 'book', imageUrl: '/assets/services/tutor.jpg', isActive: true, sortOrder: 6 },
  { id: 'electrician', nameAr: 'كهربائي', descriptionAr: 'تأسيس وصيانة الكهرباء، اللوحات، الإضاءة، وإصلاح الأعطال.', iconKey: 'zap', imageUrl: '/assets/services/electrician.jpg', isActive: true, sortOrder: 7 },
  { id: 'plumbing', nameAr: 'سباك', descriptionAr: 'إصلاح تسربات المياه، تغيير الخلاطات، تسليك الصرف، والمواسير.', iconKey: 'droplet', imageUrl: '/assets/services/plumbing.jpg', isActive: true, sortOrder: 8 },
  { id: 'ac_tech', nameAr: 'فني تكييف', descriptionAr: 'تركيب، تنظيف، شحن فريون، وصيانة التكييفات.', iconKey: 'wind', imageUrl: '/assets/services/ac_tech.jpg', isActive: true, sortOrder: 9 },
  { id: 'fridge_tech', nameAr: 'فني ثلاجات', descriptionAr: 'صيانة الثلاجات والديب فريزر، شحن فريون وتغيير الثرموستات.', iconKey: 'snowflake', imageUrl: '/assets/services/fridge_tech.jpg', isActive: true, sortOrder: 10 },
  { id: 'washer_tech', nameAr: 'فني غسالات', descriptionAr: 'إصلاح غسالات الملابس والأطباق الأوتوماتيك والنصف أوتوماتيك.', iconKey: 'wrench', imageUrl: '/assets/services/washer_tech.jpg', isActive: true, sortOrder: 11 },
  { id: 'gas_stoves', nameAr: 'فني بوتاجاز', descriptionAr: 'صيانة البوتاجازات والأفران وتنظيف الشعلات وضبط الغاز.', iconKey: 'flame', imageUrl: '/assets/services/gas_stoves.jpg', isActive: true, sortOrder: 12 },
  { id: 'water_heaters', nameAr: 'فني سخانات', descriptionAr: 'تركيب وصيانة السخانات الغاز والكهرباء وتغيير القطع.', iconKey: 'flame', imageUrl: '/assets/services/water_heaters.jpg', isActive: true, sortOrder: 13 },
  { id: 'microwave_tech', nameAr: 'فني ميكروويف', descriptionAr: 'إصلاح أعطال الميكروويف وتغيير الماجنترون واللوحات.', iconKey: 'wrench', imageUrl: '/assets/services/microwave_tech.jpg', isActive: true, sortOrder: 14 },
  { id: 'tv_screens', nameAr: 'فني شاشات', descriptionAr: 'صيانة شاشات LED وSmart TV وإصلاح الإضاءة واللوحات.', iconKey: 'tv', imageUrl: '/assets/services/tv_screens.jpg', isActive: true, sortOrder: 15 },
  { id: 'satellite_dish', nameAr: 'فني دش', descriptionAr: 'تركيب وضبط أطباق الدش والريسيفرات وتحديث الإشارات.', iconKey: 'radio', imageUrl: '/assets/services/satellite_dish.jpg', isActive: true, sortOrder: 16 },
  { id: 'cctv_cameras', nameAr: 'فني كاميرات مراقبة', descriptionAr: 'تركيب وصيانة كاميرات المراقبة وأنظمة الحماية.', iconKey: 'camera', imageUrl: '/assets/services/cctv_cameras.jpg', isActive: true, sortOrder: 17 },
  { id: 'pc_repair', nameAr: 'فني كمبيوتر', descriptionAr: 'صيانة أجهزة الكمبيوتر واللابتوب وتثبيت الأنظمة والبرامج.', iconKey: 'laptop', imageUrl: '/assets/services/pc_repair.jpg', isActive: true, sortOrder: 18 },
  { id: 'mobile_repair', nameAr: 'فني موبايلات', descriptionAr: 'تغيير شاشات وبطاريات وإصلاح سوفت وير وهارد وير الهواتف.', iconKey: 'smartphone', imageUrl: '/assets/services/mobile_repair.jpg', isActive: true, sortOrder: 19 },
  { id: 'carpenter', nameAr: 'نجار', descriptionAr: 'أعمال النجارة، تركيب وصيانة الأبواب والشبابيك والأثاث.', iconKey: 'hammer', imageUrl: '/assets/services/carpenter.jpg', isActive: true, sortOrder: 20 },
  { id: 'painter', nameAr: 'نقاش ودهانات', descriptionAr: 'دهانات وتشطيبات داخلية وخارجية وديكورات الحوائط.', iconKey: 'paintbrush', imageUrl: '/assets/services/painter.jpg', isActive: true, sortOrder: 21 },
  { id: 'blacksmith', nameAr: 'حداد', descriptionAr: 'تصنيع وصيانة الأبواب والشبابيك والأسوار الحديدية.', iconKey: 'hammer', imageUrl: '/assets/services/blacksmith.jpg', isActive: true, sortOrder: 22 },
  { id: 'alumetal_tech', nameAr: 'فني ألوميتال', descriptionAr: 'تصنيع وصيانة شبابيك وأبواب ومطابخ الألوميتال وUPVC.', iconKey: 'square', imageUrl: '/assets/services/alumetal_tech.jpg', isActive: true, sortOrder: 23 },
  { id: 'glass_tech', nameAr: 'فني زجاج', descriptionAr: 'تركيب واستبدال الزجاج السيكوريت والمرايا والواجهات.', iconKey: 'square', imageUrl: '/assets/services/glass_tech.jpg', isActive: true, sortOrder: 24 },
  { id: 'curtains_tech', nameAr: 'فني ستائر', descriptionAr: 'تركيب وصيانة جميع أنواع الستائر والبلتكانات والمواسير.', iconKey: 'layers', imageUrl: '/assets/services/curtains_tech.jpg', isActive: true, sortOrder: 25 },
  { id: 'marble_tech', nameAr: 'فني رخام', descriptionAr: 'تركيب وجلي وتلميع الرخام والجرانيت للمطابخ والأرضيات.', iconKey: 'layers', imageUrl: '/assets/services/marble_tech.jpg', isActive: true, sortOrder: 26 },
  { id: 'ceramic_tech', nameAr: 'فني سيراميك', descriptionAr: 'تركيب السيراميك والبورسلين للحوائط والأرضيات بدقة عالية.', iconKey: 'grid', imageUrl: '/assets/services/ceramic_tech.jpg', isActive: true, sortOrder: 27 },
  { id: 'flooring_tech', nameAr: 'فني أرضيات', descriptionAr: 'تركيب الباركيه وأرضيات HDF والفينيل والتشطيبات الحديثة.', iconKey: 'grid', imageUrl: '/assets/services/flooring_tech.jpg', isActive: true, sortOrder: 28 },
  { id: 'gypsum_board', nameAr: 'فني جبس بورد', descriptionAr: 'تصميم وتنفيذ أسقف جبس بورد وديكورات وإضاءة مخفية.', iconKey: 'layers', imageUrl: '/assets/services/gypsum_board.jpg', isActive: true, sortOrder: 29 },
  { id: 'roof_insulation', nameAr: 'فني عزل أسطح', descriptionAr: 'عزل حراري ومائي للأسطح والخزانات والحمامات لمنع التسربات.', iconKey: 'shield', imageUrl: '/assets/services/roof_insulation.jpg', isActive: true, sortOrder: 30 },
  { id: 'cleaning', nameAr: 'خدمات تنظيف', descriptionAr: 'تنظيف الشقق، الفلل، المفروشات، والواجهات باحترافية.', iconKey: 'sparkles', imageUrl: '/assets/services/cleaning.jpg', isActive: true, sortOrder: 31 },
  { id: 'pest_control', nameAr: 'مكافحة حشرات', descriptionAr: 'رش وإبادة الحشرات والقوارض بمواد آمنة ومعتمدة.', iconKey: 'shield', imageUrl: '/assets/services/pest_control.jpg', isActive: true, sortOrder: 32 },
  { id: 'furniture_moving', nameAr: 'نقل عفش', descriptionAr: 'فك وتغليف ونقل وتركيب الأثاث بأمان تام.', iconKey: 'truck', imageUrl: '/assets/services/furniture_moving.jpg', isActive: true, sortOrder: 33 },
  { id: 'furniture_winch', nameAr: 'ونش رفع أثاث', descriptionAr: 'رفع وإنزال الأثاث والأجهزة بأوناش هيدروليكية حديثة وآمنة.', iconKey: 'truck', imageUrl: '/assets/services/furniture_winch.jpg', isActive: true, sortOrder: 34 },
  { id: 'gardener', nameAr: 'بستاني وتنسيق حدائق', descriptionAr: 'تنسيق ورعاية الحدائق وتقليم الأشجار وتركيب أنظمة الري.', iconKey: 'sparkles', imageUrl: '/assets/services/gardener.jpg', isActive: true, sortOrder: 35 },
  { id: 'day_labor', nameAr: 'عمال باليومية', descriptionAr: 'عمال مهرة ومساعدون لأعمال التحميل والتنظيف والتشطيبات.', iconKey: 'users', imageUrl: '/assets/services/day_labor.jpg', isActive: true, sortOrder: 36 },
  { id: 'car_mechanic', nameAr: 'ميكانيكي سيارات', descriptionAr: 'فحص وصيانة المحركات والعفشة وأعطال السيارات.', iconKey: 'car', imageUrl: '/assets/services/car_mechanic.jpg', isActive: true, sortOrder: 37 },
  { id: 'car_electrician', nameAr: 'كهربائي سيارات', descriptionAr: 'إصلاح أعطال كهرباء السيارة، الدينامو، والضفيرة.', iconKey: 'zap', imageUrl: '/assets/services/car_electrician.jpg', isActive: true, sortOrder: 38 },
  { id: 'tires_tech', nameAr: 'فني إطارات', descriptionAr: 'إصلاح وتغيير الإطارات، الترصيص، وخدمة الطوارئ.', iconKey: 'circle', imageUrl: '/assets/services/tires_tech.jpg', isActive: true, sortOrder: 39 },
  { id: 'batteries_tech', nameAr: 'فني بطاريات سيارات', descriptionAr: 'فحص واستبدال وشحن بطاريات السيارات والدراجات.', iconKey: 'battery', imageUrl: '/assets/services/batteries_tech.jpg', isActive: true, sortOrder: 40 },
  { id: 'car_towing', nameAr: 'سحب وإنقاذ سيارات', descriptionAr: 'خدمة ونش إنقاذ وسحب السيارات على الطرق السريعة وداخل المدن.', iconKey: 'truck', imageUrl: '/assets/services/car_towing.jpg', isActive: true, sortOrder: 41 },
  { id: 'car_wash', nameAr: 'غسيل سيارات', descriptionAr: 'غسيل وتلميع السيارات بالبخار والفوم بالمركز أو عند منزلك.', iconKey: 'droplet', imageUrl: '/assets/services/car_wash.jpg', isActive: true, sortOrder: 42 },
  { id: 'parts_shops', nameAr: 'محلات قطع الغيار', descriptionAr: 'توفير جميع قطع الغيار الأصلية للأجهزة والسيارات والسباكة.', iconKey: 'store', imageUrl: '/assets/services/parts_shops.jpg', isActive: true, sortOrder: 43 },
  { id: 'maintenance_centers', nameAr: 'مراكز الصيانة', descriptionAr: 'مراكز صيانة معتمدة ومجهزة لفحص وإصلاح الأجهزة والمعدات.', iconKey: 'wrench', imageUrl: '/assets/services/maintenance_centers.jpg', isActive: true, sortOrder: 44 },
  { id: 'car_ac_tech', nameAr: 'فني تكييف سيارات', descriptionAr: 'فحص وشحن فريون وصيانة كمبروسر وتكييف السيارات.', iconKey: 'wind', imageUrl: '/assets/services/car_ac_tech.jpg', isActive: true, sortOrder: 45 },
  { id: 'tailor', nameAr: 'خياط وتعديل ملابس', descriptionAr: 'تفصيل وتعديل وتصليح الملابس والبدل والستائر بدقة عالية.', iconKey: 'sparkles', imageUrl: '/assets/services/tailor.jpg', isActive: true, sortOrder: 46 },
  { id: 'doors_windows_tech', nameAr: 'فني أبواب وشبابيك', descriptionAr: 'تركيب وصيانة وتعديل الأبواب الخشبية والمصفحة والشبابيك.', iconKey: 'square', imageUrl: '/assets/services/doors_windows_tech.jpg', isActive: true, sortOrder: 47 },
  { id: 'locksmith', nameAr: 'فني أقفال ومفاتيح', descriptionAr: 'فتح الأبواب المغلقة وتغيير الكوالين ونسخ المفاتيح بجميع أنواعها.', iconKey: 'shield', imageUrl: '/assets/services/locksmith.jpg', isActive: true, sortOrder: 48 },
  { id: 'water_filters', nameAr: 'فني فلاتر مياه', descriptionAr: 'تركيب وصيانة فلاتر المياه وتغيير الشمعات الدورية.', iconKey: 'droplet', imageUrl: '/assets/services/water_filters.jpg', isActive: true, sortOrder: 49 },
  { id: 'home_appliances', nameAr: 'فني تركيب وصيانة أجهزة منزلية', descriptionAr: 'تركيب وفحص وإصلاح جميع الأجهزة الكهربائية والمنزلية بالمنزل.', iconKey: 'wrench', imageUrl: '/assets/services/home_appliances.jpg', isActive: true, sortOrder: 50 },
];

// ------------------------------------------------------------------
// Media Upload Helpers (Firebase Storage)
// ------------------------------------------------------------------
export async function validateVideoDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      const dur = video.duration;
      if (!Number.isFinite(dur)) {
        reject(new Error('تعذّر قراءة مدة الفيديو. اختر ملف فيديو آخر.'));
        return;
      }
      if (dur < 5 || dur > 10.5) {
        reject(new Error(`مدة الفيديو يجب أن تكون من 5 إلى 10 ثوانٍ فقط (المدة الحالية: ${dur.toFixed(1)} ثانية).`));
        return;
      }
      resolve(Math.min(10, Math.max(5, Math.round(dur * 10) / 10)));
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('ملف الفيديو غير صالح أو غير مدعوم.'));
    };
    video.src = url;
  });
}

export async function uploadOrderMedia(
  clientId: string,
  orderId: string,
  file: Blob,
  kind: 'photo' | 'video' | 'audio',
  filename: string,
): Promise<string> {
  const safeName = `${kind}_${Date.now()}_${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const fileRef = ref(storage, `orders/${clientId}/${orderId}/${safeName}`);
  await uploadBytes(fileRef, file, {
    contentType: file.type || (kind === 'photo' ? 'image/jpeg' : kind === 'video' ? 'video/mp4' : 'audio/webm'),
  });
  return getDownloadURL(fileRef);
}

export async function uploadProviderKycFile(
  uid: string,
  file: File,
  kind: 'id_front' | 'id_back' | 'selfie_video',
): Promise<string> {
  const maxBytes = kind === 'selfie_video' ? 40 * 1024 * 1024 : 10 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(
      kind === 'selfie_video'
        ? 'حجم فيديو التحقق يجب ألا يتجاوز 40 ميجابايت.'
        : 'حجم صورة البطاقة يجب ألا يتجاوز 10 ميجابايت.',
    );
  }
  const fallbackExt = kind === 'selfie_video' ? 'mp4' : 'jpg';
  const ext = (file.name.split('.').pop() || fallbackExt).replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) || fallbackExt;
  const fileRef = ref(storage, `providers/${uid}/${kind}_${Date.now()}.${ext}`);
  await uploadBytes(fileRef, file, {
    contentType: file.type || (kind === 'selfie_video' ? 'video/mp4' : 'image/jpeg'),
  });
  return getDownloadURL(fileRef);
}

// ------------------------------------------------------------------
// Sequential Counter Helper (1000, 1001, 1002...)
// ------------------------------------------------------------------
async function allocateNextNumber(field: 'nextUserCode' | 'nextOrderNumber'): Promise<number> {
  const counterRef = doc(db, 'meta', 'counters');
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef);
      if (!snap.exists()) {
        const assigned = 1000;
        tx.set(counterRef, {
          nextUserCode: field === 'nextUserCode' ? 1001 : 1000,
          nextOrderNumber: field === 'nextOrderNumber' ? 1001 : 1000,
          updatedAt: serverTimestamp(),
        });
        return assigned;
      }
      const data = snap.data();
      const current = Number(data[field] ?? 1000);
      const assigned = current < 1000 ? 1000 : current;
      tx.update(counterRef, {
        [field]: assigned + 1,
        updatedAt: serverTimestamp(),
      });
      return assigned;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'meta/counters');
  }
}

// ------------------------------------------------------------------
// User Registration & Profile Sync
// ------------------------------------------------------------------
export interface CompleteRegistrationInput {
  displayName: string;
  phone: string;
  email?: string;
  photoUrl?: string;
  primaryRole: UserRole;
  governorate: string;
  city: string;
  district: string;
  // Provider optional fields
  specialtyId?: string;
  specialtyName?: string;
  workplace?: string;
  bio?: string;
  idFrontUrl?: string;
  idBackUrl?: string;
  selfieVideoUrl?: string;
  latitude?: number;
  longitude?: number;
  specialtyAnswers?: string;
  // Parts shop optional fields
  shopName?: string;
  partsSummary?: string;
  businessPhone?: string;
}

export function normalizePhoneKey(rawPhone: string): string {
  return toInternalPhoneKey(rawPhone);
}

export function formatE164Phone(rawPhone: string): string {
  return toInternalSmsFormat(rawPhone);
}

export function phoneToAuthEmail(rawPhone: string): string {
  const key = toInternalPhoneKey(rawPhone);
  return `p_${key}@bsouhoola.app`;
}

export function normalizeEmailKey(rawEmail?: string | null): string {
  const cleaned = (rawEmail || '').trim().toLowerCase();
  if (!cleaned || !cleaned.includes('@') || cleaned.endsWith('@bsouhoola.app')) return '';
  return cleaned
    .replace(/@/g, '_at_')
    .replace(/\./g, '_dot_')
    .replace(/[^a-z0-9_-]/g, '_')
    .slice(0, 128);
}

export async function isPhoneReservedByAnotherUser(phoneKey: string, currentUid?: string): Promise<boolean> {
  if (!phoneKey) return false;
  try {
    const snap = await getDoc(doc(db, 'phoneIndex', phoneKey));
    if (!snap.exists()) return false;
    return snap.data().uid !== currentUid;
  } catch {
    return false;
  }
}

export async function checkCrossRoleAccountConflict(params: {
  phoneKey?: string;
  emailKey?: string;
  intendedRole: UserRole;
  currentUid?: string;
}): Promise<{ conflict: boolean; reason?: 'other_role' | 'other_user' }> {
  const { phoneKey, emailKey, intendedRole, currentUid } = params;
  if (phoneKey) {
    try {
      const snap = await getDoc(doc(db, 'phoneIndex', phoneKey));
      if (snap.exists()) {
        const data = snap.data() as { uid?: string; role?: UserRole };
        if (data.role && data.role !== 'admin' && intendedRole !== 'admin' && data.role !== intendedRole) {
          return { conflict: true, reason: 'other_role' };
        }
        if (currentUid && data.uid && data.uid !== currentUid) {
          return { conflict: true, reason: 'other_user' };
        }
      }
    } catch {
      // Fall through to rules check on write
    }
  }
  if (emailKey) {
    try {
      const snap = await getDoc(doc(db, 'emailIndex', emailKey));
      if (snap.exists()) {
        const data = snap.data() as { uid?: string; role?: UserRole };
        if (data.role && data.role !== 'admin' && intendedRole !== 'admin' && data.role !== intendedRole) {
          return { conflict: true, reason: 'other_role' };
        }
        if (currentUid && data.uid && data.uid !== currentUid) {
          return { conflict: true, reason: 'other_user' };
        }
      }
    } catch {
      // Fall through to rules check on write
    }
  }
  return { conflict: false };
}

export async function bindPhoneToExistingUser(
  userProfile: UserProfile,
  formattedPhone: string,
  phoneKey: string,
  governorate?: string,
  city?: string,
  district?: string,
  displayName?: string,
): Promise<void> {
  const taken = await isPhoneReservedByAnotherUser(phoneKey, userProfile.uid);
  if (taken) {
    throw new Error('رقم الهاتف مسجّل مسبقاً بحساب آخر. يرجى إدخال رقم مختلف.');
  }
  const batch = writeBatch(db);
  const phoneRef = doc(db, 'phoneIndex', phoneKey);
  const existingPhone = await getDoc(phoneRef);
  if (!existingPhone.exists()) {
    batch.set(phoneRef, {
      uid: userProfile.uid,
      role: userProfile.primaryRole,
      createdAt: serverTimestamp(),
    });
  }
  const effectiveEmail = (userProfile.email || auth.currentUser?.email || '').trim().slice(0, 160);
  const emailKey = normalizeEmailKey(effectiveEmail);
  if (emailKey) {
    const emailRef = doc(db, 'emailIndex', emailKey);
    const existingEmail = await getDoc(emailRef).catch(() => null);
    if (existingEmail && !existingEmail.exists()) {
      batch.set(emailRef, {
        uid: userProfile.uid,
        role: userProfile.primaryRole,
        createdAt: serverTimestamp(),
      });
    }
  }
  const userUpdates: Record<string, unknown> = {
    phone: formattedPhone.slice(0, 30),
    updatedAt: serverTimestamp(),
  };
  if (effectiveEmail && !userProfile.email) userUpdates.email = effectiveEmail;
  if (displayName && displayName.trim().length >= 2) userUpdates.displayName = displayName.trim().slice(0, 100);
  if (governorate) userUpdates.governorate = governorate.slice(0, 60);
  if (city) userUpdates.city = city.slice(0, 60);
  if (district) userUpdates.district = district.slice(0, 80);

  batch.update(doc(db, 'users', userProfile.uid), userUpdates);
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `phoneIndex/${phoneKey}`);
  }
}

export async function completeUserRegistration(input: CompleteRegistrationInput): Promise<UserProfile> {
  const user = auth.currentUser;
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');

  const normalizedLocal = normalizeEgyptianMobile(input.phone);
  if (!normalizedLocal) {
    throw new Error(EGYPT_PHONE_ERROR);
  }
  const phoneKey = normalizePhoneKey(normalizedLocal);
  const cleanEmail = (input.email ?? user.email ?? '').trim().slice(0, 160);
  const emailKey = normalizeEmailKey(cleanEmail);

  if (isValidCoords(input.latitude, input.longitude) && !isInsideEgypt(input.latitude, input.longitude)) {
    throw new Error(OUTSIDE_EGYPT_ERROR_AR);
  }

  const existingRef = doc(db, 'users', user.uid);
  const existingSnap = await getDoc(existingRef);
  if (existingSnap.exists()) {
    const existingData = existingSnap.data() as UserProfile;
    if (
      existingData.primaryRole !== 'admin' &&
      input.primaryRole !== 'admin' &&
      existingData.primaryRole !== input.primaryRole
    ) {
      throw new Error(CROSS_ROLE_DUPLICATE_ERROR_AR);
    }
    if (existingData.phone && existingData.phone.trim().length >= 8) {
      return existingData;
    }
    if (phoneKey) {
      await bindPhoneToExistingUser(
        existingData,
        normalizedLocal,
        phoneKey,
        input.governorate,
        input.city,
        input.district,
        input.displayName,
      );
      if (input.photoUrl !== undefined) {
        await updateUserPhotoUrl(user.uid, input.photoUrl, existingData.photoUrl);
      }
      const updated = await getDoc(existingRef);
      return updated.data() as UserProfile;
    }
    return existingData;
  }

  const roleConflict = await checkCrossRoleAccountConflict({
    phoneKey,
    emailKey,
    intendedRole: input.primaryRole,
    currentUid: user.uid,
  });
  if (roleConflict.conflict) {
    throw new Error(
      roleConflict.reason === 'other_role'
        ? CROSS_ROLE_DUPLICATE_ERROR_AR
        : 'رقم الهاتف أو البريد الإلكتروني مسجّل مسبقاً بحساب آخر.',
    );
  }

  const userCode = await allocateNextNumber('nextUserCode');
  const isBootstrappedAdmin =
    user.email?.toLowerCase() === ADMIN_EMAIL && user.emailVerified === true;
  const effectiveRole: UserRole =
    isBootstrappedAdmin ? 'admin' : input.primaryRole === 'admin' ? 'client' : input.primaryRole;

  const hasProviderAccount = effectiveRole === 'provider';
  const hasPartsShopAccount = effectiveRole === 'parts_shop';

  const cleanName = input.displayName.trim().slice(0, 100);
  const cleanPhone = normalizedLocal;

  const safeGov = (input.governorate || '').trim() || 'مصر';
  const safeCity = (input.city || '').trim() || 'GPS';
  const safeDistrict = (input.district || '').trim() || 'GPS';

  const userData: Record<string, unknown> = {
    uid: user.uid,
    userCode,
    displayName: cleanName,
    phone: cleanPhone,
    primaryRole: effectiveRole,
    hasProviderAccount,
    hasPartsShopAccount,
    governorate: safeGov.slice(0, 60),
    city: safeCity.slice(0, 60),
    district: safeDistrict.slice(0, 80),
    accountStatus: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanEmail) {
    userData.email = cleanEmail;
  }
  if (input.photoUrl !== undefined) {
    userData.photoUrl = input.photoUrl.trim().slice(0, 600);
  }

  const codeIndexData: Record<string, unknown> = {
    userId: user.uid,
    userCode,
    displayName: cleanName,
    primaryRole: effectiveRole,
    hasProviderAccount,
    hasPartsShopAccount,
    governorate: safeGov.slice(0, 60),
    city: safeCity.slice(0, 60),
    district: safeDistrict.slice(0, 80),
    accountStatus: 'active',
    updatedAt: serverTimestamp(),
  };
  if (input.specialtyName) {
    codeIndexData.specialtyName = input.specialtyName.slice(0, 80);
  }

  const batch = writeBatch(db);
  batch.set(existingRef, userData);
  batch.set(doc(db, 'userCodes', String(userCode)), codeIndexData);
  if (phoneKey) {
    batch.set(doc(db, 'phoneIndex', phoneKey), {
      uid: user.uid,
      role: effectiveRole,
      createdAt: serverTimestamp(),
    });
  }
  if (emailKey) {
    batch.set(doc(db, 'emailIndex', emailKey), {
      uid: user.uid,
      role: effectiveRole,
      createdAt: serverTimestamp(),
    });
  }

  if (hasProviderAccount) {
    const providerData: Record<string, unknown> = {
      uid: user.uid,
      userCode,
      displayName: cleanName,
      specialtyId: (input.specialtyId || 'plumbing').slice(0, 80),
      specialtyName: (input.specialtyName || 'السباكة').slice(0, 80),
      workplace: (input.workplace || safeDistrict).slice(0, 140),
      governorate: safeGov.slice(0, 60),
      city: safeCity.slice(0, 60),
      district: safeDistrict.slice(0, 80),
      bio: (input.bio || '').slice(0, 400),
      isAvailable: false,
      status: 'pending',
      ratingSum: 0,
      ratingCount: 0,
      completedOrders: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.idFrontUrl) providerData.idFrontUrl = input.idFrontUrl.slice(0, 600);
    if (input.idBackUrl) providerData.idBackUrl = input.idBackUrl.slice(0, 600);
    if (input.selfieVideoUrl) providerData.selfieVideoUrl = input.selfieVideoUrl.slice(0, 600);
    if (typeof input.latitude === 'number' && Number.isFinite(input.latitude)) {
      providerData.latitude = input.latitude;
    }
    if (typeof input.longitude === 'number' && Number.isFinite(input.longitude)) {
      providerData.longitude = input.longitude;
    }
    if (input.specialtyAnswers?.trim()) {
      providerData.specialtyAnswers = input.specialtyAnswers.trim().slice(0, 2000);
    }
    batch.set(doc(db, 'providers', user.uid), providerData);
  }

  if (hasPartsShopAccount) {
    const shopData: Record<string, unknown> = {
      uid: user.uid,
      userCode,
      shopName: (input.shopName || cleanName).slice(0, 100),
      ownerName: cleanName,
      specialtyId: (input.specialtyId || 'plumbing').slice(0, 80),
      specialtyName: (input.specialtyName || 'السباكة').slice(0, 80),
      governorate: safeGov.slice(0, 60),
      city: safeCity.slice(0, 60),
      district: safeDistrict.slice(0, 80),
      businessPhone: (input.businessPhone || cleanPhone).slice(0, 30),
      partsSummary: (input.partsSummary || '').slice(0, 500),
      isOpen: true,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'partsShops', user.uid), shopData);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }

  const saved = await getDoc(existingRef);
  return saved.data() as UserProfile;
}

export async function activateProviderAccountForExistingUser(
  userProfile: UserProfile,
  specialtyId: string,
  specialtyName: string,
  workplace: string,
  bio: string,
  extra?: {
    idFrontUrl?: string;
    idBackUrl?: string;
    selfieVideoUrl?: string;
    latitude?: number;
    longitude?: number;
    specialtyAnswers?: string;
    governorate?: string;
    city?: string;
    district?: string;
    displayName?: string;
  },
): Promise<void> {
  const cleanName = (extra?.displayName || userProfile.displayName).trim().slice(0, 100);
  const gov = (extra?.governorate || userProfile.governorate).slice(0, 60);
  const city = (extra?.city || userProfile.city).slice(0, 60);
  const district = (extra?.district || userProfile.district).slice(0, 80);

  const providerData: Record<string, unknown> = {
    uid: userProfile.uid,
    userCode: userProfile.userCode,
    displayName: cleanName,
    specialtyId: specialtyId.slice(0, 80),
    specialtyName: specialtyName.slice(0, 80),
    workplace: workplace.slice(0, 140),
    governorate: gov,
    city,
    district,
    bio: bio.slice(0, 400),
    isAvailable: true,
    status: 'pending',
    ratingSum: 0,
    ratingCount: 0,
    completedOrders: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (extra?.idFrontUrl) providerData.idFrontUrl = extra.idFrontUrl.slice(0, 600);
  if (extra?.idBackUrl) providerData.idBackUrl = extra.idBackUrl.slice(0, 600);
  if (extra?.selfieVideoUrl) providerData.selfieVideoUrl = extra.selfieVideoUrl.slice(0, 600);
  if (typeof extra?.latitude === 'number' && Number.isFinite(extra.latitude)) {
    providerData.latitude = extra.latitude;
  }
  if (typeof extra?.longitude === 'number' && Number.isFinite(extra.longitude)) {
    providerData.longitude = extra.longitude;
  }
  if (extra?.specialtyAnswers?.trim()) {
    providerData.specialtyAnswers = extra.specialtyAnswers.trim().slice(0, 2000);
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'providers', userProfile.uid), providerData);
  batch.update(doc(db, 'users', userProfile.uid), {
    displayName: cleanName,
    governorate: gov,
    city,
    district,
    primaryRole: userProfile.primaryRole === 'admin' ? 'admin' : 'provider',
    hasProviderAccount: true,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'userCodes', String(userProfile.userCode)), {
    displayName: cleanName,
    governorate: gov,
    city,
    district,
    primaryRole: userProfile.primaryRole === 'admin' ? 'admin' : 'provider',
    hasProviderAccount: true,
    specialtyName: specialtyName.slice(0, 80),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `providers/${userProfile.uid}`);
  }
}

export async function updateProviderProfile(
  uid: string,
  userCode: number,
  updates: Partial<
    Pick<
      ProviderProfile,
      | 'displayName'
      | 'specialtyId'
      | 'specialtyName'
      | 'workplace'
      | 'governorate'
      | 'city'
      | 'district'
      | 'latitude'
      | 'longitude'
      | 'bio'
      | 'isAvailable'
    >
  >,
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'providers', uid), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
  if (updates.specialtyName || updates.governorate || updates.city || updates.district || updates.displayName) {
    const idxUpdate: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName) idxUpdate.displayName = updates.displayName;
    if (updates.specialtyName) idxUpdate.specialtyName = updates.specialtyName;
    if (updates.governorate) idxUpdate.governorate = updates.governorate;
    if (updates.city) idxUpdate.city = updates.city;
    if (updates.district) idxUpdate.district = updates.district;
    batch.update(doc(db, 'userCodes', String(userCode)), idxUpdate);
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `providers/${uid}`);
  }
}

export async function updatePartsShopProfile(
  uid: string,
  updates: Partial<Pick<PartsShop, 'shopName' | 'ownerName' | 'specialtyId' | 'specialtyName' | 'governorate' | 'city' | 'district' | 'businessPhone' | 'partsSummary' | 'isOpen'>>,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'partsShops', uid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `partsShops/${uid}`);
  }
}

export async function searchUserByCode(codeInput: string): Promise<UserCodeIndex | null> {
  const cleaned = codeInput.trim().replace(/[^0-9]/g, '');
  if (!cleaned) return null;
  try {
    const snap = await getDoc(doc(db, 'userCodes', cleaned));
    return snap.exists() ? (snap.data() as UserCodeIndex) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `userCodes/${cleaned}`);
  }
}

// ------------------------------------------------------------------
// Orders Lifecycle
// ------------------------------------------------------------------
export interface CreateOrderInput {
  clientProfile: UserProfile;
  serviceId: string;
  serviceName: string;
  governorate: string;
  city: string;
  district: string;
  description: string;
  clientPhone: string;
  exactAddress: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
  photoFile?: File | null;
  videoFile?: File | null;
  videoDurationSec?: number | null;
  audioBlob?: Blob | null;
}

export interface CreateOrderResult {
  orderId: string;
  matchedCount: number;
}

export async function createServiceOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
  const orderNumber = await allocateNextNumber('nextOrderNumber');
  const orderRef = doc(collection(db, 'orders'));
  const orderId = orderRef.id;

  let photoUrl: string | undefined;
  let videoUrl: string | undefined;
  let audioUrl: string | undefined;

  if (input.photoFile) {
    photoUrl = await uploadOrderMedia(input.clientProfile.uid, orderId, input.photoFile, 'photo', input.photoFile.name);
  }
  if (input.videoFile) {
    videoUrl = await uploadOrderMedia(input.clientProfile.uid, orderId, input.videoFile, 'video', input.videoFile.name);
  }
  if (input.audioBlob) {
    audioUrl = await uploadOrderMedia(input.clientProfile.uid, orderId, input.audioBlob, 'audio', 'voice_note.webm');
  }

  const hasClientCoords = isValidCoords(input.latitude, input.longitude);
  if (hasClientCoords && !isInsideEgypt(input.latitude, input.longitude)) {
    throw new Error(OUTSIDE_EGYPT_ERROR_AR);
  }

  // Query live Firestore strictly for approved, available providers in the EXACT matching specialty inside Egypt
  const matchedProviderIds: string[] = [];
  try {
    const provQuery = query(
      collection(db, 'providers'),
      where('specialtyId', '==', input.serviceId),
      where('status', '==', 'approved'),
      where('isAvailable', '==', true),
      limit(200),
    );
    const provSnap = await getDocs(provQuery);
    for (const d of provSnap.docs) {
      if (d.id === input.clientProfile.uid) continue;
      const p = d.data() as ProviderProfile;
      if (p.status !== 'approved' || p.isAvailable !== true || p.specialtyId !== input.serviceId) {
        continue;
      }
      if (isValidCoords(p.latitude, p.longitude) && !isInsideEgypt(p.latitude, p.longitude)) {
        continue;
      }
      if (hasClientCoords) {
        if (!isInsideEgypt(p.latitude, p.longitude)) continue;
        const distKm = calculateDistanceKm(
          input.latitude as number,
          input.longitude as number,
          p.latitude as number,
          p.longitude as number,
        );
        if (distKm > ORDER_DISPATCH_RADIUS_KM) continue;
      } else if (p.governorate !== input.governorate) {
        continue;
      }
      matchedProviderIds.push(d.id);
    }
  } catch {
    // Proceed cleanly; Cloud Function will also re-verify and dispatch notifications
  }

  const safeOrderGov = (input.governorate || '').trim() || 'مصر';
  const safeOrderCity = (input.city || '').trim() || 'GPS';
  const safeOrderDistrict = (input.district || '').trim() || 'GPS';
  const safeExactAddress = (input.exactAddress || '').trim() || 'تم تحديد الموقع عبر GPS';

  const orderData: Record<string, unknown> = {
    orderNumber,
    clientId: input.clientProfile.uid,
    clientName: input.clientProfile.displayName.slice(0, 100),
    clientCode: input.clientProfile.userCode,
    serviceId: input.serviceId.slice(0, 80),
    serviceName: input.serviceName.slice(0, 80),
    governorate: safeOrderGov.slice(0, 60),
    city: safeOrderCity.slice(0, 60),
    district: safeOrderDistrict.slice(0, 80),
    description: input.description.trim().slice(0, 1200),
    status: 'new',
    mutualAccepted: false,
    rated: false,
    notifiedProviderCount: matchedProviderIds.length,
    acceptedCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (hasClientCoords) {
    // Round to ~1.1km grid on public order header so exact coordinates stay strictly in /private/contact
    orderData.orderLat = Math.round((input.latitude as number) * 100) / 100;
    orderData.orderLng = Math.round((input.longitude as number) * 100) / 100;
  }
  if (photoUrl) orderData.photoUrl = photoUrl;
  if (videoUrl) {
    orderData.videoUrl = videoUrl;
    if (input.videoDurationSec) {
      orderData.videoDurationSec = input.videoDurationSec;
    }
  }
  if (audioUrl) orderData.audioUrl = audioUrl;

  const privateData: Record<string, unknown> = {
    clientId: input.clientProfile.uid,
    clientPhone: input.clientPhone.trim().slice(0, 30),
    exactAddress: safeExactAddress.slice(0, 300),
    updatedAt: serverTimestamp(),
  };
  if (input.landmark?.trim()) privateData.landmark = input.landmark.trim().slice(0, 160);
  if (hasClientCoords) {
    privateData.latitude = input.latitude;
    privateData.longitude = input.longitude;
  }

  const batch = writeBatch(db);
  batch.set(orderRef, orderData);
  batch.set(doc(db, 'orders', orderId, 'private', 'contact'), privateData);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `orders/${orderId}`);
  }

  // Write deduplicated targeted notifications in small chunks (<=10 per batch) so
  // Firestore security rules stay safely under the 20 document-access cap per batch.
  // Cloud Function also re-verifies and dispatches using the exact same deterministic doc ID.
  const cappedProviders = matchedProviderIds.slice(0, 50);
  for (let i = 0; i < cappedProviders.length; i += 10) {
    const chunk = cappedProviders.slice(i, i + 10);
    const notifBatch = writeBatch(db);
    for (const providerUid of chunk) {
      const notifRef = doc(db, 'notifications', `order_${orderId}_${providerUid}`);
      notifBatch.set(notifRef, {
        recipientId: providerUid,
        title: `طلب ${input.serviceName.slice(0, 60)} جديد #${orderNumber}`,
        body: 'طلب جديد قريب من موقعك (GPS). افتح الطلب للقبول أو الرفض.',
        orderId,
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }
    try {
      await notifBatch.commit();
    } catch (err) {
      console.warn('Notification chunk dispatch deferred to server function:', err);
    }
  }

  return { orderId, matchedCount: matchedProviderIds.length };
}

export async function providerAcceptOrder(
  order: ServiceOrder,
  provider: ProviderProfile,
  note?: string,
): Promise<void> {
  if (provider.status !== 'approved') {
    throw new Error('لا يمكنك قبول الطلبات قبل اعتماد حسابك من الإدارة.');
  }
  const batch = writeBatch(db);
  const respData: Record<string, unknown> = {
    providerId: provider.uid,
    providerName: provider.displayName,
    providerCode: provider.userCode,
    action: 'accepted',
    createdAt: serverTimestamp(),
  };
  if (note?.trim()) respData.note = note.trim().slice(0, 300);
  batch.set(doc(db, 'orders', order.id, 'responses', provider.uid), respData);

  // Move order to 'provider_accepted' while leaving acceptedProviderId unset so multiple
  // eligible providers can respond and the CLIENT chooses the best provider.
  batch.update(doc(db, 'orders', order.id), {
    status: 'provider_accepted',
    acceptedCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  const notifRef = doc(collection(db, 'notifications'));
  batch.set(notifRef, {
    recipientId: order.clientId,
    title: `مقدم خدمة وافق على طلبك #${order.orderNumber}`,
    body: `وافق ${provider.displayName} (كود ${provider.userCode}) على طلب ${order.serviceName}. افتح الطلب لمراجعة الموافقات واختيار مقدم الخدمة المناسب.`,
    orderId: order.id,
    isRead: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function clientSelectAcceptedProvider(
  order: ServiceOrder,
  response: OrderResponse,
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'orders', order.id), {
    status: 'accepted',
    mutualAccepted: true,
    acceptedProviderId: response.providerId,
    acceptedProviderName: response.providerName,
    acceptedProviderCode: response.providerCode,
    updatedAt: serverTimestamp(),
  });
  const notifRef = doc(collection(db, 'notifications'));
  batch.set(notifRef, {
    recipientId: response.providerId,
    title: `تم اختيارك لتنفيذ الطلب #${order.orderNumber}`,
    body: `اختارك العميل لتنفيذ طلب ${order.serviceName}. يمكنك الآن الاطلاع على بيانات التواصل والعنوان والبدء بالتنفيذ.`,
    orderId: order.id,
    isRead: false,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function providerRejectOrder(
  order: ServiceOrder,
  provider: ProviderProfile,
): Promise<void> {
  try {
    await setDoc(doc(db, 'orders', order.id, 'responses', provider.uid), {
      providerId: provider.uid,
      providerName: provider.displayName,
      providerCode: provider.userCode,
      action: 'rejected',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `orders/${order.id}/responses/${provider.uid}`);
  }
}

export async function clientConfirmProvider(order: ServiceOrder): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'orders', order.id), {
    status: 'accepted',
    mutualAccepted: true,
    updatedAt: serverTimestamp(),
  });
  if (order.acceptedProviderId) {
    const notifRef = doc(collection(db, 'notifications'));
    batch.set(notifRef, {
      recipientId: order.acceptedProviderId,
      title: `تم تأكيد الطلب #${order.orderNumber}`,
      body: `أكد العميل اختيارك لطلب ${order.serviceName}. يمكنك الآن الاطلاع على رقم الهاتف والعنوان والبدء بالتحرك.`,
      orderId: order.id,
      isRead: false,
      createdAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function clientDeclineProvider(order: ServiceOrder): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'orders', order.id), {
    status: 'new',
    mutualAccepted: false,
    acceptedProviderId: deleteField(),
    acceptedProviderName: deleteField(),
    acceptedProviderCode: deleteField(),
    updatedAt: serverTimestamp(),
  });
  if (order.acceptedProviderId) {
    const notifRef = doc(collection(db, 'notifications'));
    batch.set(notifRef, {
      recipientId: order.acceptedProviderId,
      title: `تم إلغاء الاختيار للطلب #${order.orderNumber}`,
      body: `اختار العميل الانتظار لفني آخر في طلب ${order.serviceName}.`,
      orderId: order.id,
      isRead: false,
      createdAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function clientCancelOrder(order: ServiceOrder): Promise<void> {
  try {
    await updateDoc(doc(db, 'orders', order.id), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function ensureProviderFeeRecorded(
  order: ServiceOrder,
  provider: ProviderProfile,
): Promise<void> {
  if (!order.mutualAccepted || order.acceptedProviderId !== provider.uid) return;
  const feeRef = doc(db, 'providerFees', order.id);
  try {
    const feeSnap = await getDoc(feeRef);
    if (feeSnap.exists()) return;
    const settingsSnap = await getDoc(doc(db, 'settings', 'platform'));
    const amountEgp = settingsSnap.exists()
      ? Number((settingsSnap.data() as PlatformSettings).providerFeeEgp ?? 10)
      : 10;
    await setDoc(feeRef, {
      orderId: order.id,
      orderNumber: order.orderNumber,
      providerId: provider.uid,
      providerName: provider.displayName,
      providerCode: provider.userCode,
      amountEgp,
      status: 'due',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    // Non-fatal if settings doc hasn't been initialized by admin yet
    console.warn('Fee sync skipped:', error);
  }
}

export async function providerAdvanceOrderStatus(
  order: ServiceOrder,
  provider: ProviderProfile,
  nextStatus: 'on_the_way' | 'arrived' | 'in_progress' | 'completed',
): Promise<void> {
  const statusTitles: Record<string, string> = {
    on_the_way: 'الفني في الطريق إليك',
    arrived: 'الفني وصل إلى موقعك',
    in_progress: 'بدأ الفني تنفيذ الخدمة',
    completed: 'تم إنهاء الخدمة بنجاح',
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'orders', order.id), {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });
  if (nextStatus === 'completed') {
    batch.update(doc(db, 'providers', provider.uid), {
      completedOrders: increment(1),
      updatedAt: serverTimestamp(),
    });
  }
  const notifRef = doc(collection(db, 'notifications'));
  batch.set(notifRef, {
    recipientId: order.clientId,
    title: `${statusTitles[nextStatus]} – طلب #${order.orderNumber}`,
    body: `تحديث مباشر على طلب ${order.serviceName} من الفني ${provider.displayName}.`,
    orderId: order.id,
    isRead: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function getOrderPrivateContact(orderId: string): Promise<OrderPrivateContact | null> {
  try {
    const snap = await getDoc(doc(db, 'orders', orderId, 'private', 'contact'));
    return snap.exists() ? (snap.data() as OrderPrivateContact) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `orders/${orderId}/private/contact`);
  }
}

export async function submitOrderReview(
  order: ServiceOrder,
  rating: number,
  comment: string,
): Promise<void> {
  if (!order.acceptedProviderId) throw new Error('لا يوجد فني مرتبط بهذا الطلب.');
  const safeRating = Math.min(5, Math.max(1, Math.round(rating)));
  const batch = writeBatch(db);
  batch.set(doc(db, 'reviews', order.id), {
    orderId: order.id,
    orderNumber: order.orderNumber,
    clientId: order.clientId,
    clientName: order.clientName,
    providerId: order.acceptedProviderId,
    rating: safeRating,
    comment: comment.trim().slice(0, 500),
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'orders', order.id), {
    rated: true,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'providers', order.acceptedProviderId), {
    ratingSum: increment(safeRating),
    ratingCount: increment(1),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `reviews/${order.id}`);
  }
}

// ------------------------------------------------------------------
// Complaints & Contact Admin Tickets
// ------------------------------------------------------------------
export async function createTicket(input: {
  user: UserProfile;
  type: TicketType;
  subject: string;
  message: string;
  orderId?: string;
}): Promise<void> {
  const refDoc = doc(collection(db, 'tickets'));
  const data: Record<string, unknown> = {
    userId: input.user.uid,
    userCode: input.user.userCode,
    userName: input.user.displayName,
    userPhone: input.user.phone,
    type: input.type,
    subject: input.subject.trim().slice(0, 140),
    message: input.message.trim().slice(0, 1500),
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.orderId?.trim()) {
    data.orderId = input.orderId.trim().slice(0, 128);
  }
  try {
    await setDoc(refDoc, data);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tickets/${refDoc.id}`);
  }
}

export async function adminReplyTicket(
  ticketId: string,
  status: TicketStatus,
  adminReply: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tickets', ticketId), {
      status,
      adminReply: adminReply.trim().slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tickets/${ticketId}`);
  }
}

// ------------------------------------------------------------------
// Notifications
// ------------------------------------------------------------------
export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { isRead: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

// ------------------------------------------------------------------
// Admin Operations (Services, Settings, Users, Providers, Fees)
// ------------------------------------------------------------------
export async function uploadServiceImage(serviceId: string, file: File): Promise<string> {
  const safeId = serviceId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const ext = (file.name.split('.').pop() || 'png').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6);
  const path = `services/${safeId}/cover_${Date.now()}.${ext || 'png'}`;
  const storageRef = ref(storage, path);
  await uploadBytes(storageRef, file, { contentType: file.type || 'image/png' });
  return getDownloadURL(storageRef);
}

export function sanitizeAdUrl(rawUrl?: string | null): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed.slice(0, 600);
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed.slice(0, 600);
  }
  return '';
}

export async function uploadAdImage(adId: string, file: File): Promise<string> {
  const safeId = (adId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_') || 'banner').slice(0, 64);
  const ext = (file.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6);
  // Stored under services/ad_* so existing deployed Storage rules allow Admin write + public read immediately.
  const path = `services/ad_${safeId}/banner_${Date.now()}.${ext || 'jpg'}`;
  const storageRef = ref(storage, path);
  await uploadBytes(storageRef, file, { contentType: file.type || 'image/jpeg' });
  return getDownloadURL(storageRef);
}

export async function adminUpsertAd(
  id: string | null,
  data: Omit<Advertisement, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const cleanTitle = data.title.trim().slice(0, 100);
  if (!cleanTitle) {
    throw new Error('يرجى إدخال عنوان الإعلان.');
  }
  const safeImageUrl = data.imageUrl?.trim() ? sanitizeAdUrl(data.imageUrl) : '';
  if (data.imageUrl?.trim() && !safeImageUrl) {
    throw new Error('رابط صورة الإعلان غير صالح. يجب أن يبدأ بـ https:// أو http:// أو /');
  }
  const safeLinkUrl = data.linkUrl?.trim() ? sanitizeAdUrl(data.linkUrl) : '';
  if (data.linkUrl?.trim() && !safeLinkUrl) {
    throw new Error('رابط الإعلان غير صالح. يجب أن يبدأ بـ https:// أو http:// أو /');
  }
  const safeDuration = Math.min(30, Math.max(2, Math.round(Number(data.durationSec) || 4)));
  const safeSort = Math.min(1000, Math.max(0, Math.round(Number(data.sortOrder) || 0)));

  const targetRef = id ? doc(db, 'advertisements', id) : doc(collection(db, 'advertisements'));
  const isNew = !id;

  const payload: Record<string, unknown> = {
    title: cleanTitle,
    isActive: Boolean(data.isActive),
    sortOrder: safeSort,
    durationSec: safeDuration,
    updatedAt: serverTimestamp(),
  };
  if (data.subtitle?.trim()) payload.subtitle = data.subtitle.trim().slice(0, 220);
  else if (!isNew) payload.subtitle = deleteField();
  if (data.ctaText?.trim()) payload.ctaText = data.ctaText.trim().slice(0, 40);
  else if (!isNew) payload.ctaText = deleteField();
  if (safeImageUrl) payload.imageUrl = safeImageUrl;
  else if (!isNew) payload.imageUrl = deleteField();
  if (safeLinkUrl) payload.linkUrl = safeLinkUrl;
  else if (!isNew) payload.linkUrl = deleteField();

  if (isNew) {
    payload.createdAt = serverTimestamp();
    try {
      await setDoc(targetRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `advertisements/${targetRef.id}`);
    }
  } else {
    try {
      await updateDoc(targetRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `advertisements/${targetRef.id}`);
    }
  }
  return targetRef.id;
}

export async function adminDeleteAd(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'advertisements', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `advertisements/${id}`);
  }
}

export async function adminSeedInitialPlatform(): Promise<void> {
  const existingSnap = await getDocs(query(collection(db, 'services'), limit(200)));
  const existingIds = new Set(existingSnap.docs.map((d) => d.id));
  const batch = writeBatch(db);
  for (const svc of DEFAULT_SERVICES_SEED) {
    if (!existingIds.has(svc.id)) {
      batch.set(doc(db, 'services', svc.id), {
        nameAr: svc.nameAr,
        descriptionAr: svc.descriptionAr,
        iconKey: svc.iconKey,
        imageUrl: svc.imageUrl || '',
        isActive: svc.isActive,
        sortOrder: svc.sortOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (svc.imageUrl) {
      const currentUrl = String(
        existingSnap.docs.find((d) => d.id === svc.id)?.data()?.imageUrl || '',
      );
      const isLegacyLocalAsset =
        currentUrl.startsWith('/assets/services/') &&
        (currentUrl.endsWith('.png') || currentUrl.endsWith('.svg'));
      if (!currentUrl || (isLegacyLocalAsset && svc.imageUrl.endsWith('.jpg'))) {
        batch.update(doc(db, 'services', svc.id), {
          imageUrl: svc.imageUrl,
          updatedAt: serverTimestamp(),
        });
      }
    }
  }
  batch.set(doc(db, 'settings', 'platform'), {
    providerFeeEgp: 10,
    currency: 'EGP',
    allowNewRegistrations: true,
    supportPhone: '',
    updatedAt: serverTimestamp(),
  }, { merge: true });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'services/doctor');
  }
}

export async function adminUpsertService(
  id: string,
  data: Omit<ServiceCategory, 'id' | 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const safeId = id
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  if (!safeId) throw new Error('معرّف الخدمة يجب أن يحتوي على حروف إنجليزية أو أرقام.');
  const payload: Record<string, unknown> = {
    nameAr: data.nameAr,
    descriptionAr: data.descriptionAr,
    iconKey: data.iconKey,
    isActive: data.isActive,
    sortOrder: data.sortOrder,
    updatedAt: serverTimestamp(),
  };
  if (typeof data.imageUrl === 'string') {
    payload.imageUrl = data.imageUrl.trim().slice(0, 600);
  }
  try {
    if (isNew) {
      await setDoc(doc(db, 'services', safeId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'services', safeId), payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `services/${safeId}`);
  }
}

export async function adminDeleteService(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'services', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `services/${id}`);
  }
}

export async function adminUpdatePlatformSettings(settings: Omit<PlatformSettings, 'updatedAt'>): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'platform'), {
      ...settings,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/platform');
  }
}

export async function adminSetProviderStatus(
  provider: ProviderProfile,
  status: ProviderStatus,
  adminNote?: string,
): Promise<void> {
  const batch = writeBatch(db);
  const provUpdate: Record<string, unknown> = {
    status,
    isAvailable: status === 'approved' ? true : false,
    updatedAt: serverTimestamp(),
  };
  if (typeof adminNote === 'string') {
    provUpdate.adminNote = adminNote.trim().slice(0, 500);
  } else if (status === 'approved') {
    provUpdate.adminNote = deleteField();
  }
  batch.update(doc(db, 'providers', provider.uid), provUpdate);

  if (status === 'banned' || status === 'suspended') {
    batch.update(doc(db, 'users', provider.uid), {
      accountStatus: status === 'banned' ? 'banned' : 'suspended',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'userCodes', String(provider.userCode)), {
      accountStatus: status === 'banned' ? 'banned' : 'suspended',
      updatedAt: serverTimestamp(),
    });
  } else if (status === 'approved') {
    batch.update(doc(db, 'users', provider.uid), {
      accountStatus: 'active',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'userCodes', String(provider.userCode)), {
      accountStatus: 'active',
      updatedAt: serverTimestamp(),
    });
  }

  const notifCopy: Record<ProviderStatus, { title: string; body: string }> = {
    approved: {
      title: 'تم قبول وتفعيل حسابك',
      body: 'أصبح حسابك كمقدم خدمة مقبولاً ونشطاً ويمكنك الآن استقبال طلبات العملاء في تخصصك.',
    },
    rejected: {
      title: 'تم رفض طلب الانضمام',
      body: adminNote?.trim()
        ? `تم رفض حسابك: ${adminNote.trim()}`
        : 'تم رفض حساب مقدم الخدمة من قبل الإدارة. يمكنك التواصل مع الدعم للاستفسار.',
    },
    needs_info: {
      title: 'مطلوب استكمال بيانات حسابك',
      body: adminNote?.trim()
        ? `يرجى استكمال البيانات التالية: ${adminNote.trim()}`
        : 'طلبت الإدارة استكمال بعض البيانات لاعتماد حسابك كمقدم خدمة.',
    },
    suspended: {
      title: 'تم إيقاف حسابك مؤقتاً',
      body: adminNote?.trim()
        ? `تم إيقاف حسابك مؤقتاً: ${adminNote.trim()}`
        : 'تم إيقاف حسابك عن استقبال الطلبات من قبل الإدارة.',
    },
    banned: {
      title: 'تم حظر الحساب نهائياً',
      body: 'تم حظر حسابك من منصة بسهولة لمخالفة الشروط.',
    },
    pending: {
      title: 'حسابك قيد مراجعة الإدارة',
      body: 'سيتم إشعارك فور انتهاء مراجعة بياناتك.',
    },
  };

  const notifRef = doc(collection(db, 'notifications'));
  batch.set(notifRef, {
    recipientId: provider.uid,
    title: notifCopy[status].title,
    body: notifCopy[status].body,
    isRead: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `providers/${provider.uid}`);
  }
}

export async function adminSetUserAccountStatus(
  user: UserProfile,
  accountStatus: AccountStatus,
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', user.uid), {
    accountStatus,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'userCodes', String(user.userCode)), {
    accountStatus,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
  }
}

export async function ensureSuperAdminRecord(fbUser: {
  uid: string;
  email?: string | null;
  displayName?: string | null;
  emailVerified?: boolean;
}): Promise<void> {
  if (
    !fbUser.uid ||
    !fbUser.email ||
    fbUser.email.trim().toLowerCase() !== ADMIN_EMAIL ||
    !fbUser.emailVerified
  ) {
    return;
  }

  // 1. Ensure /admins/{uid} exists with explicit role: 'super_admin' (idempotent, no duplicates)
  const adminRef = doc(db, 'admins', fbUser.uid);
  const adminSnap = await getDoc(adminRef);
  if (!adminSnap.exists()) {
    await setDoc(adminRef, {
      uid: fbUser.uid,
      email: ADMIN_EMAIL,
      role: 'super_admin',
      createdAt: serverTimestamp(),
    });
  } else {
    const adminData = adminSnap.data() as { role?: string; email?: string };
    if (adminData.role !== 'super_admin' || adminData.email !== ADMIN_EMAIL) {
      await updateDoc(adminRef, {
        role: 'super_admin',
        email: ADMIN_EMAIL,
      });
    }
  }

  // 2. Ensure /users/{uid} admin profile exists and links phone + email cleanly
  const userRef = doc(db, 'users', fbUser.uid);
  const userSnap = await getDoc(userRef);
  const phoneKey = normalizePhoneKey(ADMIN_PHONE);
  const emailKey = normalizeEmailKey(ADMIN_EMAIL);

  if (!userSnap.exists()) {
    const userCode = await allocateNextNumber('nextUserCode');
    const displayName = (fbUser.displayName || '').trim().slice(0, 100) || 'الإدارة الرئيسية - بسهولة';
    const batch = writeBatch(db);
    batch.set(userRef, {
      uid: fbUser.uid,
      userCode,
      displayName,
      phone: ADMIN_PHONE,
      email: ADMIN_EMAIL,
      primaryRole: 'admin',
      hasProviderAccount: false,
      hasPartsShopAccount: false,
      governorate: 'مصر',
      city: 'GPS',
      district: 'GPS',
      accountStatus: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'userCodes', String(userCode)), {
      userId: fbUser.uid,
      userCode,
      displayName,
      primaryRole: 'admin',
      hasProviderAccount: false,
      hasPartsShopAccount: false,
      governorate: 'مصر',
      city: 'GPS',
      district: 'GPS',
      accountStatus: 'active',
      updatedAt: serverTimestamp(),
    });
    const phoneRef = doc(db, 'phoneIndex', phoneKey);
    const phoneSnap = await getDoc(phoneRef);
    if (!phoneSnap.exists()) {
      batch.set(phoneRef, {
        uid: fbUser.uid,
        role: 'admin',
        createdAt: serverTimestamp(),
      });
    }
    if (emailKey) {
      const emailRef = doc(db, 'emailIndex', emailKey);
      const emailSnap = await getDoc(emailRef);
      if (!emailSnap.exists()) {
        batch.set(emailRef, {
          uid: fbUser.uid,
          role: 'admin',
          createdAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
    return;
  }

  const existingUser = userSnap.data() as UserProfile;
  const needsUpdate =
    existingUser.primaryRole !== 'admin' ||
    existingUser.accountStatus !== 'active' ||
    !existingUser.phone ||
    existingUser.email?.toLowerCase() !== ADMIN_EMAIL;

  if (needsUpdate) {
    const batch = writeBatch(db);
    batch.update(userRef, {
      primaryRole: 'admin',
      accountStatus: 'active',
      phone: existingUser.phone || ADMIN_PHONE,
      email: ADMIN_EMAIL,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'userCodes', String(existingUser.userCode)), {
      primaryRole: 'admin',
      accountStatus: 'active',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  }
}

export async function adminUpdateUserAccount(
  user: UserProfile,
  updates: {
    displayName: string;
    phone: string;
    accountStatus: AccountStatus;
    governorate?: string;
    city?: string;
    district?: string;
  },
): Promise<void> {
  const cleanName = updates.displayName.trim().slice(0, 100);
  if (cleanName.length < 2) {
    throw new Error('يرجى إدخال اسم صالح (حرفان على الأقل).');
  }
  const cleanPhone = normalizeEgyptianMobile(updates.phone);
  if (!cleanPhone) {
    throw new Error(EGYPT_PHONE_ERROR);
  }
  if (user.email?.toLowerCase() === ADMIN_EMAIL && updates.accountStatus !== 'active') {
    throw new Error('لا يمكن إيقاف أو حظر حساب الإدارة الرئيسي (Super Admin).');
  }
  const gov = (updates.governorate ?? user.governorate).trim().slice(0, 60) || 'مصر';
  const city = (updates.city ?? user.city).trim().slice(0, 60) || 'GPS';
  const district = (updates.district ?? user.district).trim().slice(0, 80) || 'GPS';

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', user.uid), {
    displayName: cleanName,
    phone: cleanPhone,
    accountStatus: updates.accountStatus,
    governorate: gov,
    city,
    district,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'userCodes', String(user.userCode)), {
    displayName: cleanName,
    accountStatus: updates.accountStatus,
    governorate: gov,
    city,
    district,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
  }
}

export async function adminDeleteUserRecord(user: UserProfile): Promise<void> {
  if (user.email?.toLowerCase() === ADMIN_EMAIL) {
    throw new Error('لا يمكن حذف حساب الإدارة الرئيسي (Super Admin).');
  }
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', user.uid));
  batch.delete(doc(db, 'userCodes', String(user.userCode)));
  if (user.hasProviderAccount) {
    batch.delete(doc(db, 'providers', user.uid));
  }
  if (user.hasPartsShopAccount) {
    batch.delete(doc(db, 'partsShops', user.uid));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}`);
  }
}

export async function adminSetPartsShopStatus(
  shop: PartsShop,
  status: 'pending' | 'approved' | 'suspended' | 'banned',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'partsShops', shop.uid), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `partsShops/${shop.uid}`);
  }
}

export async function adminUpdateFeeStatus(orderId: string, status: FeeStatus): Promise<void> {
  try {
    await updateDoc(doc(db, 'providerFees', orderId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `providerFees/${orderId}`);
  }
}

export async function adminCreateFeeRecordForOrder(order: ServiceOrder, amountEgp: number): Promise<void> {
  if (!order.acceptedProviderId || !order.acceptedProviderName || !order.acceptedProviderCode) return;
  try {
    await setDoc(doc(db, 'providerFees', order.id), {
      orderId: order.id,
      orderNumber: order.orderNumber,
      providerId: order.acceptedProviderId,
      providerName: order.acceptedProviderName,
      providerCode: order.acceptedProviderCode,
      amountEgp,
      status: 'due',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `providerFees/${order.id}`);
  }
}

export async function adminDeleteReview(reviewId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'reviews', reviewId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `reviews/${reviewId}`);
  }
}

export async function adminSendNotification(input: {
  recipientId: string;
  title: string;
  body: string;
  orderId?: string;
}): Promise<void> {
  const cleanTitle = input.title.trim().slice(0, 120);
  const cleanBody = input.body.trim().slice(0, 400);
  if (!input.recipientId || !cleanTitle || !cleanBody) {
    throw new Error('يرجى إدخال المستلم وعنوان ونص الإشعار.');
  }
  const payload: Record<string, unknown> = {
    recipientId: input.recipientId,
    title: cleanTitle,
    body: cleanBody,
    isRead: false,
    createdAt: serverTimestamp(),
  };
  if (input.orderId) payload.orderId = input.orderId;
  try {
    await setDoc(doc(collection(db, 'notifications')), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'notifications');
  }
}

export async function adminBroadcastNotifications(input: {
  recipientIds: string[];
  title: string;
  body: string;
}): Promise<number> {
  const cleanTitle = input.title.trim().slice(0, 120);
  const cleanBody = input.body.trim().slice(0, 400);
  const uniqueIds = Array.from(new Set(input.recipientIds.filter(Boolean)));
  if (!cleanTitle || !cleanBody) {
    throw new Error('يرجى إدخال عنوان ونص الإشعار.');
  }
  if (uniqueIds.length === 0) {
    throw new Error('لا يوجد مستلمون مطابقون لإرسال الإشعار.');
  }
  const CHUNK_SIZE = 400;
  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    for (const recipientId of chunk) {
      batch.set(doc(collection(db, 'notifications')), {
        recipientId,
        title: cleanTitle,
        body: cleanBody,
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'notifications');
    }
  }
  return uniqueIds.length;
}

export async function adminSetAdminAccess(user: UserProfile, grant: boolean): Promise<void> {
  if (!grant && user.email?.toLowerCase() === ADMIN_EMAIL) {
    throw new Error('لا يمكن سحب صلاحيات حساب الإدارة الرئيسي (Super Admin).');
  }
  const batch = writeBatch(db);
  const adminRef = doc(db, 'admins', user.uid);
  const nextRole: UserRole = grant
    ? 'admin'
    : user.hasProviderAccount
      ? 'provider'
      : user.hasPartsShopAccount
        ? 'parts_shop'
        : 'client';
  if (grant) {
    const adminDoc: Record<string, unknown> = {
      uid: user.uid,
      role: user.email?.toLowerCase() === ADMIN_EMAIL ? 'super_admin' : 'admin',
      createdAt: serverTimestamp(),
    };
    if (user.email) adminDoc.email = user.email.slice(0, 160);
    batch.set(adminRef, adminDoc);
  } else {
    batch.delete(adminRef);
  }
  batch.update(doc(db, 'users', user.uid), {
    primaryRole: nextRole,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'userCodes', String(user.userCode)), {
    primaryRole: nextRole,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `admins/${user.uid}`);
  }
}

export async function adminUpdateOrderStatus(
  orderId: string,
  status: ServiceOrder['status'],
): Promise<void> {
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function adminDeleteOrder(orderId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'orders', orderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `orders/${orderId}`);
  }
}

export async function adminDeleteNotification(notifId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'notifications', notifId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `notifications/${notifId}`);
  }
}

export async function fetchActiveServices(): Promise<ServiceCategory[]> {
  try {
    const q = query(collection(db, 'services'), where('isActive', '==', true), limit(120));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ServiceCategory, 'id'>) }))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    console.warn('Could not fetch active services:', error);
    return [];
  }
}

export async function fetchProviderReviews(providerId: string): Promise<Review[]> {
  try {
    const q = query(
      collection(db, 'reviews'),
      where('providerId', '==', providerId),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) }));
  } catch (error) {
    console.warn('Could not load reviews:', error);
    return [];
  }
}

export async function fetchMyRejectedOrderIds(
  providerId: string,
  specialtyId?: string,
): Promise<Set<string>> {
  try {
    const constraints = specialtyId
      ? [where('status', 'in', ['new', 'provider_accepted']), where('serviceId', '==', specialtyId), limit(50)]
      : [where('status', '==', 'new'), limit(40)];
    const snap = await getDocs(query(collection(db, 'orders'), ...constraints));
    const rejected = new Set<string>();
    await Promise.all(
      snap.docs.map(async (orderDoc) => {
        const respSnap = await getDoc(doc(db, 'orders', orderDoc.id, 'responses', providerId));
        if (respSnap.exists() && respSnap.data().action === 'rejected') {
          rejected.add(orderDoc.id);
        }
      }),
    );
    return rejected;
  } catch {
    return new Set();
  }
}

export async function fetchMyAcceptedOrderIds(
  providerId: string,
  specialtyId: string,
): Promise<Set<string>> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'orders'),
        where('status', '==', 'provider_accepted'),
        where('serviceId', '==', specialtyId),
        limit(50),
      ),
    );
    const accepted = new Set<string>();
    await Promise.all(
      snap.docs.map(async (orderDoc) => {
        const respSnap = await getDoc(doc(db, 'orders', orderDoc.id, 'responses', providerId));
        if (respSnap.exists() && respSnap.data().action === 'accepted') {
          accepted.add(orderDoc.id);
        }
      }),
    );
    return accepted;
  } catch {
    return new Set();
  }
}

// ------------------------------------------------------------------
// Client Profile Photo Compression, Upload & Deletion
// ------------------------------------------------------------------
const AVATAR_MAX_RAW_BYTES = 15 * 1024 * 1024;
const AVATAR_MAX_COMPRESSED_BYTES = 2 * 1024 * 1024;
const AVATAR_TARGET_SIZE = 512;
const AVATAR_JPEG_QUALITY = 0.78;

function extractUserAvatarStoragePath(url: string | null | undefined, uid: string): string | null {
  if (!url) return null;
  const marker = '/o/';
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  const rawPath = url.slice(idx + marker.length).split('?')[0];
  try {
    const decoded = decodeURIComponent(rawPath);
    return decoded.startsWith(`users/${uid}/avatar/`) ? decoded : null;
  } catch {
    return null;
  }
}

export async function compressAvatarImage(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) {
    throw new Error('يرجى اختيار ملف صورة صالح (JPG أو PNG أو WebP).');
  }
  if (file.size > AVATAR_MAX_RAW_BYTES) {
    throw new Error('حجم الصورة كبير جداً. الحد الأقصى قبل الضغط هو 15 ميجابايت.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تعذّر قراءة ملف الصورة. يرجى اختيار صورة أخرى.'));
      el.src = objectUrl;
    });

    const minSide = Math.max(1, Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const targetSize = Math.min(AVATAR_TARGET_SIZE, minSide);
    const sx = Math.max(0, Math.floor(((img.naturalWidth || img.width) - minSide) / 2));
    const sy = Math.max(0, Math.floor(((img.naturalHeight || img.height) - minSide) / 2));

    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('تعذّر تجهيز الصورة للرفع. يرجى المحاولة مرة أخرى.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetSize, targetSize);
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', AVATAR_JPEG_QUALITY);
    });
    if (!blob) {
      throw new Error('تعذّر ضغط الصورة. يرجى المحاولة مرة أخرى.');
    }
    if (blob.size > AVATAR_MAX_COMPRESSED_BYTES) {
      throw new Error('حجم الصورة بعد الضغط لا يزال كبيراً. يرجى اختيار صورة أخرى.');
    }
    return blob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadUserAvatar(uid: string, file: File): Promise<string> {
  const compressed = await compressAvatarImage(file);
  const path = `users/${uid}/avatar/profile_${Date.now()}.jpg`;
  const storageRef = ref(storage, path);
  await uploadBytes(storageRef, compressed, {
    contentType: 'image/jpeg',
    cacheControl: 'public, max-age=31536000',
  });
  return getDownloadURL(storageRef);
}

export async function updateUserPhotoUrl(
  uid: string,
  photoUrl: string,
  previousPhotoUrl?: string | null,
): Promise<void> {
  const cleanUrl = photoUrl.trim().slice(0, 600);
  try {
    await updateDoc(doc(db, 'users', uid), {
      photoUrl: cleanUrl,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }

  const oldPath = extractUserAvatarStoragePath(previousPhotoUrl, uid);
  const newPath = extractUserAvatarStoragePath(cleanUrl, uid);
  if (oldPath && oldPath !== newPath) {
    try {
      await deleteObject(ref(storage, oldPath));
    } catch (cleanupErr) {
      console.warn('Old avatar cleanup skipped:', cleanupErr);
    }
  }
}

export type { ProviderFee, SupportTicket };

