# إضافة ملف `google-services.json` لتفعيل الإشعارات الفورية (FCM)

1. افتح Firebase Console ← مشروع `gen-lang-client-0081759132`.
2. اضغط أيقونة **Project settings** ← **Your apps** ← **Add app** ← اختر **Android**.
3. أدخل البيانات التالية:
   - **Android package name:** `com.bsouhoola.app`
   - **App nickname:** `B.souHoolA بسهولة`
   - **Debug / Release SHA-1:** أضف بصمة SHA-1 لمفتاح التوقيع (مطلوبة لتسجيل الدخول بـ Google والهاتف).
4. حمّل ملف `google-services.json` وضعه في هذا المجلد بالضبط:
   `android/app/google-services.json`
5. سيتعرف `android/app/build.gradle` على الملف تلقائياً عند البناء ويُفعّل `com.google.gms.google-services`.
