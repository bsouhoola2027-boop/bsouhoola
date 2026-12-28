# تقرير إصلاح مشروع Android – بسهولة (B.souHoolA)

## 1. الأخطاء الفعلية التي تم اكتشافها وإصلاحها نهائياً
1. **نقص ملفات Gradle Wrapper الرسمية (`gradlew`, `gradlew.bat`, `gradle-wrapper.jar`, `gradle-wrapper.properties`):**
   - ظهر خطأ حقيقي عند تشغيل `cap doctor`: `[error] gradlew file is missing in android`.
   - **الحل:** تم استخراج Gradle Wrapper الرسمي من حزمة `@capacitor/cli@7.6.11` (`gradle-8.11.1-all.zip`) مع تفعيل صلاحية التنفيذ على `gradlew`.
2. **نقص ملف `activity_main.xml` (`res/layout/activity_main.xml`):**
   - ملف التخطيط الأساسي الذي يعتمد عليه `BridgeActivity` كان مفقوداً.
   - **الحل:** تم استخراج `activity_main.xml` الرسمي المتوافق مع Capacitor 7.
3. **نقص ملفات المزامنة الأصلية للإضافات (`capacitor.settings.gradle`, `capacitor.build.gradle`, `capacitor.plugins.json`, `cordova.js`):**
   - **الحل:** تم تثبيت جميع حزم Capacitor 7.6.11 داخل `exports/android-app/` وتنفيذ `npx cap sync android` فعلياً بنجاح (6 إضافات متزامنة).
4. **خطأ تعارض `applicationIdSuffix ".debug"` مع `google-services.json`:**
   - كان يتسبب بفشل بناء Debug APK برسالة `No matching client found for package name 'com.bsouhoola.app.debug'`.
   - **الحل:** إزالة اللاحقة `.debug` ليتطابق `com.bsouhoola.app` في كل من APK و AAB مع Firebase Console.
5. **نقص متغيرات `variables.gradle` المطلوبة لإضافات Capacitor 7:**
   - إضافة `kotlin_version = '1.9.25'`، `androidxExifInterfaceVersion = '1.3.7'`، `androidxMaterialVersion = '1.12.0'`، `playServicesLocationVersion = '21.3.0'`، `firebaseMessagingVersion = '24.1.0'`.
6. **تعارض مسار `storeFile` في توقيع Release (`android/app/build.gradle`):**
   - تم تعديله ليقرأ `rootProject.file(...)` مع فحص أمان كامل يضمن عدم فشل البناء إذا لم يُضف ملف `key.properties` بعد، وتحديث `key.properties.example`.
7. **إزالة إعدادات Gradle / AGP / Java المهجورة:**
   - استبدال `aaptOptions` بـ `androidResources`، واستبدال `rootProject.buildDir` بـ `rootProject.layout.buildDirectory`، وإزالة `android.enableJetifier=true`، وإزالة `setDatabaseEnabled` المهجور من `MainActivity.java`.
8. **تحديث اسم التطبيق إلى `بسهولة` وإصلاح سمة SplashScreen لنظام Android 12–15:**
   - ضبط `app_name` و `title_activity_main` و `appName` إلى **`بسهولة`**.
   - إضافة `windowSplashScreenBackground` و `windowSplashScreenAnimatedIcon` و `postSplashScreenTheme` في `styles.xml`.
9. **إصلاح وتطوير GitHub Actions Workflows:**
   - إنشاء سير عمل في جذر المستودع `.github/workflows/build-android.yml` (يعمل مباشرة عند دفع المشروع عبر زر GitHub في AI Studio) بالإضافة إلى نسخة مستقلة داخل `exports/android-app/.github/workflows/build-android.yml`.
   - استخدام `env:` للأسرار بدلاً من `if: ${{ secrets.* }}` غير المسموح به في بعض سياقات GitHub Actions، وتثبيت `platforms;android-35` و `build-tools;35.0.0`، وحفظ النواتج في `exports/android-app/build/`.

## 2. ما تم التحقق منه فعلياً داخل هذه البيئة
- **`npm --prefix exports/android-app install`:** نجح (تم تثبيت 100 حزمة متوافقة مع Capacitor 7.6.11).
- **`npx cap sync android`:** نجح خلال 0.185 ثانية (رمز الخروج `0`).
- **`npx cap doctor`:** نجح بالكامل: **`[success] Android looking great! 👌`** (رمز الخروج `0`).
- **فحص صحة ملفات XML و JSON للمشروع الأصلي و `exports/android-app/`:** سيتم تأكيده بعد التحديثات.
- **بناء الويب الأصلي وفحص TypeScript (`vite build` / `tsc --noEmit`):** نجحا دون أخطاء.

## 3. لماذا لم يتم إنتاج `.apk` و `.aab` داخل بيئة السحابة مباشرة؟
- التحقق الفعلي أظهر أن هذه الحاوية تعمل بحساب `appuser` بدون صلاحيات `sudo`، ولا تحتوي على **JDK 21** أو **Gradle** أو **Android SDK**.
- لذلك **لا توجد روابط تحميل APK أو AAB مولّدة داخل هذه الجلسة** التزاماً بعدم ادعاء إنشاء ملفات غير موجودة أو استخدام مفاتيح توقيع وهمية.
- الحل الفعلي الجاهز للتنفيذ الفوري الآن: اضغط زر **GitHub** لإرسال المشروع ثم شغّل **Actions → Build B.souHoolA Android APK & AAB** (أو افتح `exports/android-app/android` في Android Studio).

## 4. البيانات والمفاتيح الحقيقية المطلوبة منك فقط
1. **ملف `google-services.json`** لتطبيق Android (`com.bsouhoola.app`) من **Firebase Console → Project settings → Add Android app** (لتفعيل إشعارات الدفع FCM).
2. **مفتاح التوقيع الحقيقي (`.jks`)** مع كلمات المرور (`ANDROID_STORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) لتوقيع ملف `bsouhoola-release.aab` قبل رفعه إلى Google Play.
3. **إضافة بصمات SHA-1 و SHA-256** في Firebase Console لضمان عمل تسجيل الدخول عبر Google والهاتف داخل تطبيق Android.
