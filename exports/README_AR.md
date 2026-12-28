# دليل استخراج وتشغيل ونشر منصة بسهولة – B.souHoolA

تم تجهيز واستخراج نسختين مستقلتين ومنفصلتين من المشروع الأصلي بالكامل مع الحفاظ التام على جميع الشاشات والألوان والخطوط والأيقونات وقواعد بيانات Firebase ووظائف العميل ومقدم الخدمة ومحلات قطع الغيار والإدارة.

## هيكل المخرجات المنظمة
- **`backups/`** — النسخة الاحتياطية الكاملة للمشروع الأصلي قبل أي تعديلات:
  - `backups/bsouhoola-original-backup-2026-12-28.tar.gz` (225 ملفاً + ملف التحقق `.sha256`).
- **`exports/web/`** — نسخة موقع الويب المستقلة الجاهزة للنشر وربط النطاق `bsouhoola.com`:
  - `dist/` — نسخة الإنتاج المبنية فعلياً وجاهزة للرفع الفوري (164 ملفاً).
  - `src/` و `public/` و `functions/` — الشيفرة المصدرية والوظائف السحابية الكاملة.
  - `firebase.json` و `vercel.json` و `netlify.toml` و `hosting-configs/` — إعدادات النشر وربط النطاق `bsouhoola.com`.
  - الدليل التفصيلي: `exports/web/README_WEB_AR.md` و `exports/web/hosting-configs/DNS_BSOUHOOLA_COM_AR.md`.
- **`exports/android-app/`** — مشروع تطبيق Android المستقل (Capacitor 7، `com.bsouhoola.app`):
  - `www/` و `android/app/src/main/assets/public/` — تحتوي على النسخة الحقيقية المبنية من التطبيق.
  - `android/` — مشروع Android Gradle جاهز مع الأيقونات بجميع المقاسات (`mdpi`–`xxxhdpi`) وشاشة البداية وصلاحيات RTL و GPS والكاميرا والإشعارات.
  - `play-store-assets/icon_512.png` — أيقونة جاهزة لمتجر Google Play.
  - `build-android.sh` و `build-android.ps1` و `.github/workflows/build-android.yml` — أوامر وسير عمل البناء لإخراج **APK** و **AAB**.
  - الدليل التفصيلي: `exports/android-app/README_ANDROID_AR.md`.
- **`exports/EXPORT_REPORT_AR.md`** — التقرير التفصيلي لما تم استخراجه وفحصه وما يتطلب تنفيذه خارج بيئة السحابة.

## الروابط الحية الحالية للاختبار
- **رابط الاختبار المشترك (Preview):** `https://ais-pre-skwuqdegskmsrcargm7k4i-252699887616.europe-west1.run.app`
- **رابط التطوير:** `https://ais-dev-skwuqdegskmsrcargm7k4i-252699887616.europe-west1.run.app`

## إعدادات Firebase الموحّدة (للويب و Android)
- **Project ID:** `gen-lang-client-0081759132`
- **Firestore Database ID:** `ai-studio-c7a76599-f1c8-4a27-aee4-4c6776eb498f`
- **Storage Bucket:** `gen-lang-client-0081759132.firebasestorage.app`
- **Auth Domain:** `gen-lang-client-0081759132.firebaseapp.com`
