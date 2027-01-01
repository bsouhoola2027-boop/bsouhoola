import type { ServiceCategory } from '../types';

export interface ServiceClassificationMatch {
  serviceId: string;
  serviceName: string;
  score: number;
  confidence: number;
  matchedKeywords: string[];
}

/**
 * Deterministic Arabic & Egyptian-dialect keyword dictionary mapped to B.souHooLA service IDs.
 * Runs instantaneously offline on Web and Android without needing external AI API keys.
 */
const SERVICE_KEYWORDS: Record<string, string[]> = {
  plumbing: ['سباك', 'سباكة', 'ماسورة', 'مواسير', 'حنفية', 'خلاط', 'تسريب', 'تسرب', 'صرف', 'بالوعة', 'سيفون', 'مرحاض', 'حمام', 'بانيو', 'حوض'],
  electrician: ['كهرباء', 'كهربائي', 'ماس كهربائي', 'فيشة', 'مفتاح نور', 'لمبة', 'لوحة مفاتيح', 'قاطع', 'كابل', 'سلك', 'انقطاع كهرباء', 'نجفة', 'إنارة'],
  ac_tech: ['تكييف', 'مكيف', 'فريون', 'تبريد', 'كومبريسور', 'كمبروسر', 'ريموت تكييف', 'تنظيف تكييف', 'صيانة تكييف'],
  fridge_tech: ['ثلاجة', 'تلاجة', 'ديب فريزر', 'فريزر', 'ثرموستات', 'مبتبردش', 'مابتبردش', 'نوفروست'],
  washer_tech: ['غسالة', 'أوتوماتيك', 'فوق أوتوماتيك', 'غسالة أطباق', 'تصريف غسالة', 'مبتعصرش', 'حلة غسالة'],
  gas_stoves: ['بوتاجاز', 'بوتجاز', 'فرن', 'شعلة', 'غاز', 'إشعال ذاتي', 'فونية'],
  water_heaters: ['سخان', 'سخان غاز', 'سخان كهرباء', 'مياه سخنة', 'مفيش ميه سخنة'],
  microwave_tech: ['ميكروويف', 'مايكروويف', 'ماجنترون', 'تسخين'],
  tv_screens: ['شاشة', 'تلفزيون', 'تليفزيون', 'ريسيفر', 'ليد', 'سمارت تي في', 'إضاءة شاشة', 'باور شاشة'],
  satellite_dish: ['دش', 'طبق دش', 'إشارة', 'قنوات', 'نايل سات', 'ريسيفر', 'لاقط', 'عدسة دش'],
  cctv_cameras: ['كاميرا', 'كاميرات مراقبة', 'دي في آر', 'مراقبة', 'تسجيل كاميرات'],
  pc_repair: ['كمبيوتر', 'لابتوب', 'ويندوز', 'هارد', 'رام', 'طابعة', 'واي فاي', 'راوتر', 'شبكة'],
  mobile_repair: ['موبايل', 'تليفون', 'هاتف', 'شاشة موبايل', 'بطارية موبايل', 'شاحن', 'سوفت وير'],
  carpenter: ['نجار', 'نجارة', 'خشب', 'دولاب', 'سرير', 'كرسي', 'ترابيزة', 'مطبخ خشب', 'مفصلة'],
  painter: ['نقاش', 'دهان', 'دهانات', 'بوية', 'حائط', 'سقف', 'معجون', 'ورق حائط'],
  blacksmith: ['حداد', 'حدادة', 'حديد', 'لحام', 'سور', 'بوابة حديد', 'شباك حديد'],
  alumetal_tech: ['ألوميتال', 'الوميتال', 'شباك ألوميتال', 'مطبخ ألوميتال', 'يو بي في سي', 'upvc'],
  glass_tech: ['زجاج', 'إزاز', 'مراية', 'مرآة', 'سيكوريت', 'لوح زجاج'],
  curtains_tech: ['ستارة', 'ستائر', 'بلتكانة', 'ماسورة ستارة', 'رول'],
  marble_tech: ['رخام', 'جرانيت', 'جلي رخام', 'تلميع رخام', 'رخامة مطبخ'],
  ceramic_tech: ['سيراميك', 'بورسلين', 'بلاط', 'تركيب سيراميك', 'تكسير بلاط'],
  flooring_tech: ['باركيه', 'أرضيات', 'اتش دي اف', 'hdf', 'فينيل'],
  gypsum_board: ['جبس بورد', 'جبس', 'أسقف معلقة', 'سبوت لايت', 'بيت نور'],
  roof_insulation: ['عزل', 'عزل أسطح', 'عزل مائي', 'عزل حراري', 'نشع', 'رطوبة سقف'],
  cleaning: ['تنظيف', 'نظافة', 'غسيل سجاد', 'تنظيف شقة', 'تنظيف أنتريه', 'تنظيف واجهات'],
  pest_control: ['حشرات', 'مكافحة حشرات', 'صراصير', 'نمل', 'بق', 'فئران', 'رش مبيدات'],
  furniture_moving: ['نقل عفش', 'نقل أثاث', 'تغليف عفش', 'فك وتركيب عفش', 'عربية نقل'],
  furniture_winch: ['ونش رفع', 'ونش أثاث', 'ونش عفش', 'رفع عفش'],
  gardener: ['بستاني', 'جنايني', 'حديقة', 'جنينة', 'تقليم أشجار', 'زرع', 'نجيلة'],
  day_labor: ['عامل', 'عمال', 'يومية', 'شيل', 'تحميل', 'تعتيق'],
  car_mechanic: ['ميكانيكي', 'موتور', 'عفشة', 'فرامل', 'سيارة', 'عربية', 'زيت موتور', 'سير كاتينة'],
  car_electrician: ['كهربائي سيارات', 'دينامو', 'مارش', 'ضفيرة', 'فيوز سيارة'],
  tires_tech: ['كاوتش', 'إطار', 'إطارات', 'بنشر', 'ترصيص', 'عجلة'],
  batteries_tech: ['بطارية سيارة', 'بطارية عربية', 'بطارية نامت', 'شحن بطارية'],
  car_towing: ['ونش إنقاذ', 'سحب سيارة', 'إنقاذ سيارة', 'عطل على الطريق'],
  car_wash: ['غسيل سيارة', 'غسيل عربية', 'تلميع سيارة', 'بوليش', 'بخار سيارة'],
  car_ac_tech: ['تكييف سيارة', 'تكييف عربية', 'شحن فريون سيارة'],
  locksmith: ['مفاتيح', 'قفل', 'كالون', 'باب مقفول', 'نسخ مفتاح', 'كوالين'],
  doors_windows_tech: ['باب خشب', 'باب مصفح', 'شباك', 'تظبيط باب'],
  water_filters: ['فلتر مياه', 'فلتر', 'شمعة فلتر', 'تغيير شمعات', 'ممبرين'],
  home_appliances: ['جهاز منزلي', 'أجهزة منزلية', 'خلاط كهربائي', 'مكنسة', 'مكواة'],
  tailor: ['خياط', 'ترزي', 'تفصيل', 'تعديل ملابس', 'تقصير', 'سوستة'],
  doctor: ['دكتور', 'طبيب', 'كشف منزلي', 'زيارة طبية', 'ضغط', 'سكر'],
  nurse: ['ممرض', 'ممرضة', 'تمريض', 'حقن', 'حقنة', 'غيار جرح', 'محلول', 'قسطرة'],
  engineer: ['مهندس', 'هندسي', 'تصميم معماري', 'إشراف تنفيذ', 'رسم هندسي'],
  lawyer: ['محامي', 'قانوني', 'عقد', 'استشارة قانونية', 'قضية'],
  accountant: ['محاسب', 'ضرائب', 'محاسبة', 'ميزانية', 'حسابات'],
  tutor: ['مدرس', 'درس خصوصي', 'مراجعة', 'رياضيات', 'انجليزي', 'لغة عربية'],
  parts_shops: ['قطع غيار', 'قطعة غيار', 'محل قطع', 'إكسسوارات'],
  maintenance_centers: ['مركز صيانة', 'توكيل', 'صيانة معتمدة'],
};

function normalizeArabicText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[ًٌٍَُِّْـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Classifies a free-text customer description against the live Firestore services catalog.
 * Returns ranked matches with deterministic confidence scores (0..100).
 */
export function classifyServiceRequest(
  description: string,
  availableServices: ServiceCategory[],
  limit = 3,
): ServiceClassificationMatch[] {
  const normalized = normalizeArabicText(description || '');
  if (!normalized || availableServices.length === 0) return [];

  const matches: ServiceClassificationMatch[] = [];

  for (const svc of availableServices) {
    if (!svc.isActive) continue;
    const baseKeywords = SERVICE_KEYWORDS[svc.id] || [];
    const nameTokens = normalizeArabicText(svc.nameAr)
      .split(' ')
      .filter((t) => t.length >= 3);
    const allKeywords = Array.from(new Set([...baseKeywords, ...nameTokens]));

    const matchedKeywords: string[] = [];
    let score = 0;

    for (const kw of allKeywords) {
      const nkw = normalizeArabicText(kw);
      if (!nkw) continue;
      if (normalized.includes(nkw)) {
        matchedKeywords.push(kw);
        // Prefer specific multi-word phrases and exact service names
        score += nkw.includes(' ') ? 3 : nkw.length >= 5 ? 2 : 1.5;
      }
    }

    if (score > 0) {
      const confidence = Math.min(98, Math.round((score / (score + 2.5)) * 100));
      matches.push({
        serviceId: svc.id,
        serviceName: svc.nameAr,
        score,
        confidence,
        matchedKeywords: matchedKeywords.slice(0, 5),
      });
    }
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, limit);
}
