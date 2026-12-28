# B.souHoolA – بسهولة (دليل النشر وبناء Android APK/AAB)

## 1. إعدادات Firebase المطلوبة
- **Firestore Database ID**: `ai-studio-c7a76599-f1c8-4a27-aee4-4c6776eb498f`
- **Project ID**: `gen-lang-client-0081759132`
- **المشرف الافتراضي (Admin)**: `bsouhoola2027@gmail.com`

لتفعيل الدخول عبر رسائل SMS (رقم الهاتف):
1. افتح Firebase Console -> **Authentication** -> **Sign-in method**.
2. فعّل **Phone**.
3. أضف نطاق الموقع في **Authorized domains**.
4. يمكنك إضافة أرقام اختبار (Test phone numbers) أثناء التجربة.

لتفعيل رفع الصور والفيديوهات والتسجيلات الصوتية:
1. افتح Firebase Console -> **Storage** -> اضغط **Get Started**.
2. انشر قواعد التخزين: `firebase deploy --only storage`

لنشر الوظائف السحابية (الإشعارات وحساب الرسوم التلقائي من الخادم):
```bash
cd functions && npm install && npm run build
firebase deploy --only functions
```

## 2. بناء تطبيق Android بصيغة APK و AAB
يعمل تطبيق Android بنفس شاشات وقاعدة بيانات الموقع عبر **Capacitor**:
```bash
npm install
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
npx cap sync android
npx cap open android
```
- انسخ ملف `android/app/src/main/AndroidManifest.xml` المرفق لضبط الصلاحيات ودعم RTL.
- أضف ملف `google-services.json` داخل `android/app/`.
- من Android Studio اختر:
  - **Build -> Generate Signed Bundle / APK -> APK** للتثبيت المباشر.
  - **Build -> Generate Signed Bundle / APK -> Android App Bundle (AAB)** للنشر على Google Play.
