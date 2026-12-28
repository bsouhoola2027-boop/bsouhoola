# تقرير الاستخراج والفحص – منصة بسهولة B.souHoolA

## 1. ملخص حالة المخرجات (A – G)
| الرمز | المطلوب | الحالة | المسار / التفاصيل |
|---|---|---|---|
| **A** | مجلد كامل لموقع الويب جاهز للنشر | **مكتمل ومبني فعلياً** | `exports/web/` (يتضمن `dist/` جاهز للرفع + الشيفرة + `functions/` + إعدادات استضافة `bsouhoola.com`) |
| **B** | رابط اختبار للموقع بعد نشره | **متاح حالياً عبر روابط المنصة** | `https://ais-pre-skwuqdegskmsrcargm7k4i-252699887616.europe-west1.run.app` (ولربط `bsouhoola.com` استخدم زر Publish أو راجع `exports/web/hosting-configs/DNS_BSOUHOOLA_COM_AR.md`) |
| **C** | مجلد كامل لمشروع تطبيق Android | **مكتمل وجاهز للبناء** | `exports/android-app/` (Capacitor 7، `com.bsouhoola.app`، `targetSdk 35`، أيقونات وشاشة بداية، RTL، ملفات Gradle و GitHub Actions) |
| **D** | ملف APK للتثبيت والاختبار | **لم يُنشأ داخل هذه البيئة** | بيئة السحابة لا تحتوي على JDK 21 / Gradle / Android SDK. المشروع وأوامر البناء جاهزة لإخراج `app-debug.apk`. |
| **E** | ملف AAB جاهز للرفع على Google Play | **لم يُنشأ داخل هذه البيئة** | يحتاج JDK 21 / Android SDK ومفتاح توقيع Release `.jks` خاص بك. المشروع وأوامر البناء جاهزة لإخراج `app-release.aab`. |
| **F** | نسخة احتياطية كاملة من المشروع الأصلي | **مكتمل ومؤكّد** | `backups/bsouhoola-original-backup-2026-12-28.tar.gz` (225 ملفاً، 51 ميجابايت، بصمة SHA-256 محفوظة) |
| **G** | تقرير الفحص والمتطلبات المتبقية | **مكتمل** | هذا الملف (`exports/EXPORT_REPORT_AR.md`) |

## 2. نتائج الفحص الآلي والأمني (تم التحقق فعلياً)
- **فحص TypeScript (`tsc --noEmit`):** نجح بدون أخطاء.
- **بناء نسخة الإنتاج للويب (`vite build`):** نجح خلال 1.58 ثانية وأنتج 164 ملفاً داخل `dist/` (55 ميجابايت شاملة جميع الصور والأيقونات الـ 50 للخدمات وأيقونات العلامة التجارية و `manifest.json`).
- **فحص قواعد أمان Firestore (`eslint firestore.rules`):** نجح بدون أخطاء أو ثغرات.
- **فحص الأسرار وكلمات المرور:** لم يُعثر على أي كلمات مرور مكشوفة أو مفاتيح خاصة في `src/` أو `functions/` أو `public/` أو `android/`.
- **فحص خرائط Google:** لا توجد أي مراجع لخرائط Google (`maps.googleapis` / `google.maps`).
- **فحص الروابط الداخلية و النوافذ المنبثقة:** لا توجد روابط تطوير مثبتة (`ais-dev-` / `localhost:3000`) ولا استدعاءات `window.alert` أو `window.open`.
- **دعم اللغة العربية و RTL:** مُفعّل في `index.html` (`lang="ar" dir="rtl"`) و `manifest.json` و `AndroidManifest.xml` (`android:supportsRtl="true"`) و `MainActivity.java`.
- **فصل الصلاحيات والأدوار:** مُتحقق في الشيفرة المصدرية (`src/App.tsx`) وقواعد `firestore.rules` مع شاشة منع تلقائية للحسابات الموقوفة/المحظورة (`suspended` / `banned`) وحصر لوحة الإدارة والبحث بالأكواد على حسابات الإدارة فقط.
- **فحص الأصول والصور:** جميع صور الخدمات الـ 50 وأيقونات العلامة التجارية (`192`, `512`, `1024`) وشاشة البداية تم نسخها بنجاح وتوليد مقاسات Android (`mdpi` حتى `xxxhdpi`) منها فعلياً.

## 3. ما لم يُختبر تفاعلياً داخل بيئة السحابة (يتطلب اختبارك الحي)
نظراً لعدم وجود متصفح تفاعلي متصل بحسابات اختبار أو هاتف Android فعلي أو أدوات Gradle/Android SDK داخل السحابة:
1. **اختبار تسجيل الدخول والتسجيل الحي** (Google / الهاتف / SMS) وإنشاء طلب خدمة وقبوله وتقييمه وإرسال إشعارات FCM عبر حسابات عميل ومقدم خدمة وإدارة حقيقية.
2. **اختبار تفعيل `Phone Auth` و `Storage` و `Cloud Functions`** من داخل Firebase Console لمشروع `gen-lang-client-0081759132`.
3. **إنشاء وتوقيع `APK` و `AAB`** باستخدام Android Studio أو GitHub Actions المرفقة، واختبار تشغيلهما على هاتف Android فعلي (بما في ذلك سلوك `signInWithPopup` داخل WebView).
4. **ملاحظة حجم الحزمة:** يحتوي مجلد `public/assets/aistudio/` على صور مرجعية قديمة تم الإبقاء عليها التزاماً بعدم حذف أي ملف من المشروع الأصلي. يمكنك حذفها اختيارياً لاحقاً إذا أردت تقليص حجم حزمة الويب أو APK.

## 4. الخطوات المتبقية للإطلاق الكامل
1. **الموقع (`bsouhoola.com`):** انشر `exports/web/dist` (عبر Firebase Hosting أو Vercel أو Netlify أو cPanel) وأضف `bsouhoola.com` و `www.bsouhoola.com` إلى **Firebase Authentication → Authorized domains**.
2. **قواعد Firebase والوظائف السحابية:** انشر `storage.rules` و `functions/` بعد تفعيل Firebase Storage.
3. **تطبيق Android:**
   - أضف `google-services.json` داخل `exports/android-app/android/app/`.
   - افتح `exports/android-app/android` في Android Studio (أو شغّل `.github/workflows/build-android.yml` على GitHub) لتوليد `app-debug.apk` و `app-release.aab`.
   - أنشئ مفتاح التوقيع `.jks` وأضف بصمات SHA-1 و SHA-256 في Firebase Console قبل الرفع إلى Google Play Console.
4. **مراجعة الأمان:** يُنصح بمراجعة قواعد `firestore.rules` و `storage.rules` بشكل دوري قبل فتح المنصة للجمهور على نطاق واسع.
