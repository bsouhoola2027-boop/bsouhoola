# تطبيق بسهولة (B.souHoolA) – مشروع Android المعتمد (Capacitor 7)

تمت مراجعة المشروع وإصلاح جميع أخطاء البناء والتعارضات وتنفيذ `npx cap sync android` وفحص `npx cap doctor` بنجاح (`Android looking great!`).

## بيانات التطبيق المعتمد
- **اسم التطبيق:** `بسهولة`
- **Package Name:** `com.bsouhoola.app`
- **Android SDK:** `compileSdk 35` / `targetSdk 35` / `minSdk 23`
- **Java / Gradle / AGP:** `JDK 21` / `Gradle 8.11.1` / `AGP 8.7.2`
- **Capacitor:** `7.6.11` مع 6 إضافات متوافقة (`app`, `camera`, `geolocation`, `push-notifications`, `splash-screen`, `status-bar`)
- **دعم العربية و RTL:** مفعّل في `index.html` و `AndroidManifest.xml` و `MainActivity.java`.
- **الصلاحيات:** GPS/الموقع، الكاميرا، الميكروفون، الوسائط، والإشعارات (`POST_NOTIFICATIONS`)، وتُطلب فقط عند استخدام الميزة.

## الطريقة الأسرع لإنتاج ملفات APK و AAB (GitHub Actions – بدون تثبيت Android Studio)
1. اضغط زر **GitHub** في AI Studio لدفع المشروع إلى مستودع GitHub خاص بك.
   - يتضمن المستودع تلقائياً ملف `.github/workflows/build-android.yml` (ونسخة مستقلة داخل `exports/android-app/.github/workflows/build-android.yml`).
2. *(اختياري لبناء AAB موقّع وتفعيل إشعارات FCM)* افتح **Settings → Secrets and variables → Actions** في مستودع GitHub وأضف:
   - `GOOGLE_SERVICES_JSON`: محتوى ملف `google-services.json` محوّلاً إلى Base64.
   - `ANDROID_KEYSTORE_BASE64`: ملف مفتاح التوقيع الحقيقي `.jks` محوّلاً إلى Base64.
   - `ANDROID_STORE_PASSWORD`: كلمة مرور Keystore.
   - `ANDROID_KEY_ALIAS`: اسم Alias المفتاح (مثال: `bsouhoola`).
   - `ANDROID_KEY_PASSWORD`: كلمة مرور المفتاح.
3. افتح تبويب **Actions** ← اختر **Build B.souHoolA Android APK & AAB** ← اضغط **Run workflow**.
4. بعد اكتمال البناء (حوالي 5 دقائق)، حمّل الملفات من أسفل صفحة التشغيل (**Artifacts**):
   - `bsouhoola-debug-apk` (`bsouhoola-debug.apk`)
   - `bsouhoola-release-aab` (`bsouhoola-release.aab`)

## الطريقة الثانية: البناء محلياً عبر Android Studio أو سطر الأوامر
- **Android Studio:** افتح مجلد `exports/android-app/android` ← انتظر Gradle Sync ← **Build → Build APK(s)** أو **Generate Signed Bundle / APK → Android App Bundle**.
- **Linux / macOS / WSL:**
  ```bash
  chmod +x build-android.sh
  ./build-android.sh
  ```
- **Windows (PowerShell):**
  ```powershell
  .\build-android.ps1
  ```
تُحفظ الملفات الناتجة تلقائياً داخل `exports/android-app/build/`.

## خطوات إنشاء مفتاح التوقيع الحقيقي (.jks)
```bash
keytool -genkey -v -keystore android/bsouhoola-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias bsouhoola
```
احتفظ بملف `.jks` وكلمات المرور في مكان آمن جداً؛ فقدانه يمنع تحديث التطبيق مستقبلاً على Google Play.

## خطوات رفع التطبيق على Google Play Console (مختصرة)
1. أنشئ تطبيقاً جديداً في **Google Play Console** باسم **بسهولة** واللغة الافتراضية **العربية**.
2. ارفع أيقونة `512×512` من `play-store-assets/icon_512.png` + لقطات شاشة الهاتف + رابط سياسة الخصوصية.
3. أكمل أقسام **Data Safety** (الموقع، الكاميرا، رقم الهاتف، الإشعارات) وتصنيف المحتوى.
4. افتح **Testing → Internal testing** (أو **Production**) ← **Create new release** ← ارفع ملف **`bsouhoola-release.aab` الموقّع**.
5. أضف بصمة **SHA-1 / SHA-256** (من Play App Signing) إلى **Firebase Console → Project settings → Android app (`com.bsouhoola.app`)** لضمان عمل تسجيل الدخول بـ Google والهاتف.
6. أرسل الإصدار للمراجعة ثم النشر.
